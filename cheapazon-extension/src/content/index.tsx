import React from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrencyFromDomain } from '../utils/currency';
import { getProductDetails } from '../utils/scraper';
import Toast from '../components/Toast';
import StatusBanner from '../components/StatusBanner';
import type { StatusBannerType } from '../components/StatusBanner';
import '../style.css';

console.log('Deep Match Content Script Loaded');

type Status = 'idle' | 'scanning' | 'found' | 'not_found' | 'error' | 'not_product' | 'paused';

// Tab-scoped state machine
let currentStatus: Status = 'idle';
let currentMatch: any = null;
let scanStartedAt = 0;
let toastShown = false;
let popupPort: chrome.runtime.Port | null = null;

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
  try { port.postMessage(currentSnapshot()); } catch {}
});

type DebouncedFunction<T extends (...args: any[]) => any> = (...args: Parameters<T>) => void;

function debounce<T extends (...args: any[]) => any>(func: T, wait: number): DebouncedFunction<T> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

// Fast ASIN check from URL — no DOM parsing needed
const hasAsinInUrl = () => /\/dp\/[A-Z0-9]{10}/.test(window.location.pathname);

// Immediately signals scanning state using URL check before debounced full analysis
const quickInit = async () => {
  const enabled = await new Promise<boolean>((resolve) => {
    chrome.storage.local.get(['enabled'], (result) => resolve(result.enabled !== false));
  });
  if (!enabled) { setStatus('paused'); return; }

  if (hasAsinInUrl()) {
    toastShown = false;
    scanStartedAt = Date.now();
    setStatus('scanning');
  } else {
    setStatus('not_product');
  }
};

const runAnalysis = async () => {
  const enabled = await new Promise<boolean>((resolve) => {
    chrome.storage.local.get(['enabled'], (result) => {
      resolve(result.enabled !== false);
    });
  });

  if (!enabled) {
    setStatus('paused');
    return;
  }

  const hostname = window.location.hostname;
  const currency = getCurrencyFromDomain(hostname);

  const product = getProductDetails();
  if (!product) {
    setStatus('not_product');
    return;
  }

  // Preserve scanStartedAt from quickInit if already scanning to avoid progress bar jump
  if (currentStatus !== 'scanning') {
    scanStartedAt = Date.now();
  }
  toastShown = false;
  setStatus('scanning');

  chrome.runtime.sendMessage(
    {
      type: 'SEARCH_ALI',
      payload: {
        asin: product.asin,
        title: product.title,
        price: product.price,
        imageUrl: product.imageUrl,
        currency,
        domain: hostname.includes('ca') ? 'amazon.ca' : 'amazon.com',
      },
    },
    (response) => {
      console.log('Background Response:', response);
      if (response && response.success && response.data) {
        const comparison = response.data;
        if (comparison.found && comparison.match) {
          setStatus('found', comparison.match);
        } else {
          setStatus('not_found');
        }
      } else {
        console.error('Background API call failed:', response?.error);
        setStatus('error');
      }
    }
  );
};

const init = debounce(() => {
  runAnalysis();
}, 300);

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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { quickInit(); init(); });
} else {
  quickInit();
  init();
}
