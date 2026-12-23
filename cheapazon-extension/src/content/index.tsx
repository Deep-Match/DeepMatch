import React from 'react';
import { createRoot } from 'react-dom/client';
import { CONSENT_KEY, hasConsent } from '../utils/consent';
import { getAsin, getProductDetails } from '../utils/scraper';
import { recordDeal } from '../utils/stats';
import Toast from '../components/Toast';
import StatusBanner from '../components/StatusBanner';
import type { StatusBannerType } from '../components/StatusBanner';
import '../style.css';

type Status = 'idle' | 'scanning' | 'found' | 'not_found' | 'error' | 'unreadable' | 'not_product' | 'paused';

// Tab-scoped state machine
let currentStatus: Status = 'idle';
let currentMatch: any = null;
let scanStartedAt = 0;
let toastShown = false;
let popupPort: chrome.runtime.Port | null = null;
/** Goes up with every scan, so an answer for a product the shopper has left is ignored. */
let scanId = 0;

function currentSnapshot() {
  return { status: currentStatus, match: currentMatch, scanStartedAt };
}

async function setStatus(status: Status, match?: any) {
  currentStatus = status;
  currentMatch = match ?? null;

  // Primary channel: storage (popup receives live via onChanged)
  chrome.storage.local.set({
    dmLiveStatus: {
      status,
      match: currentMatch,
      scanStartedAt,
      url: window.location.href,
      ts: Date.now(),
    },
  });

  // Secondary: port push (best-effort)
  if (popupPort) {
    try {
      popupPort.postMessage(currentSnapshot());
    } catch { /* keep port intact; onDisconnect handles cleanup */ }
  }

  const showAllToasts = await new Promise<boolean>((resolve) => {
    chrome.storage.local.get(['showAllToasts'], (result) => {
      resolve(result.showAllToasts === true);
    });
  });

  if (status === 'found' && match) {
    if (showAllToasts) {
      if (!toastShown) {
        clearExistingBanners();
        showToast(match);
        toastShown = true;
      }
    } else if (popupPort) {
      // Popup is open — no toast
    } else {
      // Popup closed — show toast (existing behavior)
      if (!toastShown) {
        clearExistingBanners();
        showToast(match);
        toastShown = true;
      }
    }
  } else if (status === 'not_found') {
    if (showAllToasts) {
      showStatusBanner('not_found');
    }
  } else if (status === 'scanning') {
    if (showAllToasts) {
      showStatusBanner('searching');
    }
  }
}

// Listen for popup port connections — popupPort != null means popup is open
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'deepmatch-popup') return;
  popupPort = port;
  port.onDisconnect.addListener(() => { popupPort = null; });
  port.onMessage.addListener((message) => { if (message?.type === 'retry') start(); });
  try { port.postMessage(currentSnapshot()); } catch {}
});

const isEnabled = async () => (await chrome.storage.local.get(['enabled'])).enabled !== false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The price can arrive a few seconds after the page itself. */
async function readProduct(isCurrent: () => boolean) {
  for (let attempt = 0; ; attempt++) {
    const product = getProductDetails();
    if (!product || (product.title && product.price > 0) || attempt === 6 || !isCurrent()) return product;
    await sleep(700);
  }
}

async function start(delay = 0) {
  const id = ++scanId;
  const isCurrent = () => id === scanId;

  if (!(await hasConsent())) return; // The popup asks for it
  if (!(await isEnabled())) { if (isCurrent()) setStatus('paused'); return; }
  if (!isCurrent()) return;
  if (!getAsin(window.location.pathname)) { setStatus('not_product'); return; }

  toastShown = false;
  scanStartedAt = Date.now();
  setStatus('scanning');

  await sleep(delay);
  const product = await readProduct(isCurrent);
  if (!isCurrent()) return;
  if (!product) { setStatus('not_product'); return; }
  if (!product.title || !product.price) { setStatus('unreadable'); return; }

  const response = await chrome.runtime
    .sendMessage({
      type: 'SEARCH_ALI',
      payload: { ...product, domain: product.currency === 'CAD' ? 'amazon.ca' : 'amazon.com' },
    })
    .catch(() => null);
  if (!isCurrent()) return;

  if (!response?.success) {
    setStatus(response?.reason === 'unreadable' ? 'unreadable' : 'error');
  } else if (response.data?.found && response.data.match) {
    setStatus('found', response.data.match);
    recordDeal(product.asin, product.currency, response.data.match.savings).catch(() => {});
  } else {
    setStatus('not_found');
  }
}

/** Choosing another colour or size changes the address without loading a new page. */
function watchForAnotherProduct() {
  let asin = getAsin(window.location.pathname);
  const timer = setInterval(() => {
    if (!chrome.runtime?.id) { clearInterval(timer); return; } // The extension was updated or removed
    const next = getAsin(window.location.pathname);
    if (next === asin) return;
    asin = next;
    clearExistingBanners();
    start(1500);
  }, 1000);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.enabled || changes[CONSENT_KEY])) {
    if (changes.enabled?.newValue === false) clearExistingBanners();
    start();
  }
});

// Remove any existing toast/banner containers before rendering new ones
const clearExistingBanners = () => {
  document.getElementById('deep-match-root')?.remove();
  document.getElementById('deep-match-banner')?.remove();
};

// Shared helper: mount a React element into a shadow DOM container
const renderInShadow = (id: string, renderFn: (onClose: () => void) => React.ReactElement) => {
  document.getElementById(id)?.remove();

  const container = document.createElement('div');
  container.id = id;
  container.style.cssText = 'position:fixed;top:16px;right:16px;z-index:99999;';
  document.body.appendChild(container);

  const shadowRoot = container.attachShadow({ mode: 'open' });
  const styleElement = document.createElement('style');
  shadowRoot.appendChild(styleElement);

  const cssUrl = chrome.runtime.getURL('content.css');
  fetch(cssUrl)
    .then((r) => r.text())
    .then((css) => { styleElement.textContent = css; })
    .catch((err) => console.error('Failed to load Deep Match CSS:', err));

  const root = createRoot(shadowRoot);
  const handleClose = () => { root.unmount(); container.remove(); };

  root.render(
    <React.StrictMode>
      {renderFn(handleClose)}
    </React.StrictMode>
  );
};

const showToast = (match: any) => {
  renderInShadow('deep-match-root', (onClose) => <Toast match={match} onClose={onClose} />);
};

const showStatusBanner = (type: StatusBannerType) => {
  renderInShadow('deep-match-banner', (onClose) => <StatusBanner type={type} onClose={onClose} />);
};

start(300);
watchForAnotherProduct();
