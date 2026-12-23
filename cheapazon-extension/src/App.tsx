import { useEffect, useRef, useState } from 'react'
import Consent from './components/Consent'
import { hasConsent } from './utils/consent'
import { isSupportedSite } from './utils/currency'

type ContentStatus = 'idle' | 'scanning' | 'found' | 'not_found' | 'error' | 'unreadable' | 'not_product' | 'paused' | 'needs_reload'

type MatchData = {
  aliTitle: string
  aliPrice: number
  currency: string
  savings: number
  affiliateUrl: string
  imageUrl: string
}

function App() {
  const [enabled, setEnabled] = useState(true)
  const [consent, setConsent] = useState<boolean | null>(null)
  const [showAllToasts, setShowAllToasts] = useState(false)
  const [isAmazon, setIsAmazon] = useState(false)
  const [contentStatus, setContentStatus] = useState<ContentStatus | null>(null)
  const [displayStatus, setDisplayStatus] = useState<ContentStatus | null>(null)
  const [matchData, setMatchData] = useState<MatchData | null>(null)
  const [scanStartedAt, setScanStartedAt] = useState(0)
  const [scanComplete, setScanComplete] = useState(false)
  const [stats, setStats] = useState({ dealsFound: 0, totalSavingsUSD: 0, totalSavingsCAD: 0 })
  const portRef = useRef<chrome.runtime.Port | null>(null)
  const initialScanTime = useRef(Date.now())

  useEffect(() => {
    let activeTabUrl = ''
    hasConsent().then(setConsent)

    type LiveStatusPayload = { status: ContentStatus; match: MatchData | null; scanStartedAt: number; url: string }

    const sameTab = (a: string, b: string) => {
      try {
        const ua = new URL(a)
        const ub = new URL(b)
        return ua.hostname === ub.hostname && ua.pathname === ub.pathname
      } catch { return false }
    }

    const applyStatus = (v: LiveStatusPayload) => {
      setContentStatus(v.status)
      setMatchData(v.match)
      setScanStartedAt(v.scanStartedAt)
    }

    // Primary live channel: storage.onChanged
    const onChanged = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local' || !changes.dmLiveStatus) return
      const v = changes.dmLiveStatus.newValue as LiveStatusPayload
      if (v && sameTab(v.url, activeTabUrl)) applyStatus(v)
    }
    chrome.storage.onChanged.addListener(onChanged)

    chrome.storage.local.get(
      ['enabled', 'showAllToasts', 'dealsFound', 'totalSavingsUSD', 'totalSavingsCAD'],
      (result) => {
        const isEnabled = result.enabled !== false
        setEnabled(isEnabled)
        setShowAllToasts(result.showAllToasts === true)
        setStats({
          dealsFound: Number(result.dealsFound) || 0,
          totalSavingsUSD: Number(result.totalSavingsUSD) || 0,
          totalSavingsCAD: Number(result.totalSavingsCAD) || 0,
        })

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          const tab = tabs[0]
          const url = tab?.url || ''
          activeTabUrl = url
          const amazon = URL.canParse(url) && isSupportedSite(new URL(url).hostname)
          setIsAmazon(amazon)

          // Initial read of dmLiveStatus (for when popup opens after scan already ran)
          chrome.storage.local.get(['dmLiveStatus'], (result) => {
            const dmLiveStatus = result.dmLiveStatus as LiveStatusPayload | undefined
            if (dmLiveStatus && sameTab(dmLiveStatus.url, activeTabUrl)) applyStatus(dmLiveStatus)
          })

          if (amazon && tab?.id) {
            try {
              const port = chrome.tabs.connect(tab.id, { name: 'deepmatch-popup' })
              portRef.current = port

              // Secondary channel: port (best-effort, idempotent with storage)
              port.onMessage.addListener(
                (msg: { status: ContentStatus; match: MatchData | null; scanStartedAt: number }) => {
                  setContentStatus(msg.status)
                  setMatchData(msg.match)
                  setScanStartedAt(msg.scanStartedAt)
                }
              )

              port.onDisconnect.addListener(() => {
                portRef.current = null
                // Nobody is listening: the page was opened before the extension was installed or updated.
                if (chrome.runtime.lastError) setContentStatus('needs_reload')
              })
            } catch {
              // Port failure doesn't affect isAmazon — URL is the sole decider
            }
          }
        })
      }
    )

    return () => {
      chrome.storage.onChanged.removeListener(onChanged)
      portRef.current?.disconnect()
    }
  }, [])

  // Transition scanning → result: fill progress to 100%, then switch view after 250ms
  useEffect(() => {
    if (!contentStatus) return

    if (contentStatus === 'scanning') {
      setScanComplete(false)
      setDisplayStatus('scanning')
      return
    }

    const wasScanning = displayStatus === 'scanning'
    const isResult = contentStatus === 'found' || contentStatus === 'not_found'

    if (wasScanning && isResult) {
      setScanComplete(true)
      const timer = setTimeout(() => {
        setDisplayStatus(contentStatus)
        setScanComplete(false)
      }, 250)
      return () => clearTimeout(timer)
    } else {
      setDisplayStatus(contentStatus)
    }
  }, [contentStatus])

  const handleToggle = () => {
    const newEnabled = !enabled
    setEnabled(newEnabled)
    chrome.storage.local.set({ enabled: newEnabled })
  }

  const handleShowAllToastsChange = (checked: boolean) => {
    setShowAllToasts(checked)
    chrome.storage.local.set({ showAllToasts: checked })
  }

  const version = chrome.runtime.getManifest().version
  const isOff = !enabled

  const renderBody = () => {
    if (consent === null) return null
    if (!consent) return <Consent onAgree={() => setConsent(true)} />
    if (!enabled) return <StatePaused />
    if (!isAmazon) return <StateNonAmazon />

    switch (displayStatus) {
      case 'scanning':
        return <StateScanning scanStartedAt={scanStartedAt} complete={scanComplete} />
      case 'found':
        return matchData ? <StateFound match={matchData} /> : <StateScanning scanStartedAt={scanStartedAt || initialScanTime.current} complete={false} />
      case 'not_found':
        return <StateNotFound />
      case 'not_product':
        return <StateNotProduct />
      case 'error':
        return (
          <StateMessage
            title="Price search is unavailable"
            text="We couldn't reach the price search. Please try again in a moment."
            action="Try again"
            onAction={() => portRef.current?.postMessage({ type: 'retry' })}
          />
        )
      case 'unreadable':
        return (
          <StateMessage
            title="Couldn't read this product's price"
            text="It may be out of stock, need an option selected, or be shown in a currency other than USD or CAD."
            action="Try again"
            onAction={() => portRef.current?.postMessage({ type: 'retry' })}
          />
        )
      case 'needs_reload':
        return (
          <StateMessage
            title="Reload this page to start"
            text="It was opened before Deep Match was installed or updated."
            action="Reload page"
            onAction={() => { chrome.tabs.reload(); window.close() }}
          />
        )
      case 'paused':
        return <StatePaused />
      default:
        // On Amazon, treat idle/null as scanning — analysis starts within 300ms of page load
        return <StateScanning scanStartedAt={scanStartedAt || initialScanTime.current} complete={false} />
    }
  }

  return (
    <div className="w-[360px] bg-white rounded-xl overflow-hidden" style={{ fontFamily: 'system-ui, sans-serif' }}>
      {/* Accent bar */}
      <div className="h-[5px]" style={{ backgroundColor: '#284677' }} />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <img
            src="logo48.png"
            alt="Deep Match"
            className="w-7 h-7 rounded-[7px]"
            style={{ filter: isOff ? 'grayscale(1)' : 'none' }}
          />
          <span className="font-semibold text-base" style={{ color: isOff ? '#9ca3af' : '#111' }}>
            Deep Match
          </span>
        </div>
        {consent && <button
          role="switch"
          aria-checked={enabled}
          onClick={handleToggle}
          className="relative w-11 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
          style={{ backgroundColor: enabled ? '#16a34a' : '#d1d5db' }}
        >
          <span
            className="block w-5 h-5 bg-white rounded-full shadow transition-transform"
            style={{ transform: enabled ? 'translateX(22px)' : 'translateX(2px)', marginTop: '2px' }}
          />
        </button>}
      </div>

      <div className="border-t border-gray-100" />

      {/* Body */}
      <div className="px-4 py-4">
        {renderBody()}

        {/* Settings */}
        {consent && <div className="mt-4 pt-3 border-t border-gray-100">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showAllToasts}
              onChange={(e) => handleShowAllToastsChange(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded"
              style={{ accentColor: '#284677' }}
            />
            <div>
              <span className="text-xs font-medium text-gray-700">Show all progress as banners</span>
              <p className="text-xs text-gray-400 mt-0.5">
                Off by default. When on, searching / no-match also pop up as banners.
              </p>
            </div>
          </label>
        </div>}
      </div>

      {/* Stats */}
      <div className="border-t border-gray-100" />
      <div className="px-4 py-3">
        {stats.dealsFound > 0 ? (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>💰</span>
            <span>
              {stats.dealsFound} cheaper {stats.dealsFound === 1 ? 'alternative' : 'alternatives'} found
              {stats.totalSavingsUSD > 0 && ` · $${stats.totalSavingsUSD.toFixed(2)} USD less in total`}
              {stats.totalSavingsCAD > 0 && ` · $${stats.totalSavingsCAD.toFixed(2)} CAD less in total`}
            </span>
          </div>
        ) : (
          <p className="text-sm text-gray-400">Start browsing Amazon to find deals</p>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-gray-100" />
      <div className="flex items-center justify-between px-4 py-2 text-xs text-gray-400">
        <span>v{version}</span>
        <div className="flex items-center gap-2">
          <a href="https://chromewebstore.google.com/detail/naahhklfgpomkehjiopcipdkopmmjigm?utm_source=item-share-cb" target="_blank" rel="noopener noreferrer" className="hover:text-gray-600">★ Rate</a>
          <span>·</span>
          <a href="https://mail.google.com/mail/?view=cm&fs=1&to=infoscalibrew@gmail.com&su=Deep%20Match%20Feedback" target="_blank" rel="noopener noreferrer" className="hover:text-gray-600">Feedback</a>
          <span>·</span>
          <a href="https://deep-match.github.io/DeepMatch/privacy.html" target="_blank" rel="noopener noreferrer" className="hover:text-gray-600">Privacy</a>
        </div>
      </div>
    </div>
  )
}


function StateScanning({ scanStartedAt, complete }: { scanStartedAt: number; complete: boolean }) {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (complete) {
      setProgress(100)
      return
    }

    // Simulated progress: 0 → ~90% over ~4s using ease-out curve.
    // Pure visual effect — does not reflect actual backend progress.
    const maxProgress = 90
    const duration = 4000
    const startTime = scanStartedAt > 0 ? scanStartedAt : Date.now()

    const update = () => {
      const elapsed = Date.now() - startTime
      const raw = (1 - Math.exp(-elapsed / duration)) * maxProgress
      setProgress(Math.min(Math.round(raw), maxProgress))
    }

    const interval = setInterval(update, 100)
    update()
    return () => clearInterval(interval)
  }, [scanStartedAt, complete])

  const label =
    progress < 30
      ? 'Reading product…'
      : progress < 65
      ? 'Searching for similar items…'
      : 'Matching product & image…'

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-gray-700">Looking for a lower price…</span>
        <span className="text-sm font-semibold" style={{ color: '#284677' }}>{progress}%</span>
      </div>
      <div className="w-full rounded-full h-2 overflow-hidden" style={{ backgroundColor: '#E3E9F4' }}>
        <div
          className="h-2 rounded-full transition-all duration-100"
          style={{ width: `${progress}%`, backgroundColor: '#284677' }}
        />
      </div>
      <p className="mt-2 text-xs text-gray-400">{label}</p>
    </div>
  )
}

function StateFound({ match }: { match: MatchData }) {
  const { aliTitle, savings, currency, aliPrice, affiliateUrl, imageUrl } = match
  const originalPrice = savings + aliPrice
  const discountPercent = originalPrice > 0 ? Math.round((savings / originalPrice) * 100) : 0

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
      <div className="p-3">
        <div className="flex gap-3">
          {/* Thumbnail — gray placeholder if no image */}
          <div className="shrink-0 w-[58px] h-[58px] rounded-lg overflow-hidden border border-gray-100 bg-gray-100 flex items-center justify-center">
            {imageUrl ? (
              <img src={imageUrl} alt="Product" className="w-full h-full object-cover" />
            ) : (
              <svg className="w-6 h-6 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            )}
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <span
              className="inline-block rounded-full font-semibold"
              style={{ background: '#fde7dc', color: '#9a3412', fontSize: '10.5px', padding: '2px 8px' }}
            >
              SIMILAR ITEM FOR LESS
            </span>
            <p className="mt-1.5 text-xs text-gray-600 leading-snug line-clamp-2" title={aliTitle}>{aliTitle}</p>
            <div className="mt-1.5">
              <p className="text-xs line-through" style={{ color: '#9ca3af' }}>
                Amazon {currency} {originalPrice.toFixed(2)}
              </p>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-xl font-bold text-gray-900">{currency} {aliPrice.toFixed(2)}</span>
                <span className="text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#dcfce7', color: '#166534' }}>
                  -{discountPercent}%
                </span>
              </div>
            </div>
            <a
              href={affiliateUrl}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="mt-2 block w-full text-center text-white text-xs font-bold py-1.5 px-3 rounded-lg transition-colors hover:opacity-90"
              style={{ backgroundColor: '#111' }}
            >
              See similar item
            </a>
          </div>
        </div>
        <p className="mt-2 leading-snug text-gray-500" style={{ fontSize: '11px' }}>
          Similar, not always identical. Opens our partner marketplace: it may ship from overseas, and shipping and tax may be extra. Affiliate link: we may earn a commission, at no extra cost to you.
        </p>
      </div>
    </div>
  )
}

function StateNotFound() {
  return (
    <div className="text-center py-2">
      <div className="text-3xl mb-2">🔍</div>
      <p className="text-sm font-semibold text-gray-700">No cheaper alternative found</p>
      <p className="mt-1 text-xs text-gray-400">We found nothing similar for less.</p>
    </div>
  )
}

function StateMessage({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className="text-center py-2">
      <p className="text-sm font-semibold text-gray-700">{title}</p>
      <p className="mt-1 text-xs text-gray-500">{text}</p>
      <button
        onClick={onAction}
        className="mt-3 px-4 py-1.5 rounded-lg text-white text-xs font-semibold hover:opacity-90"
        style={{ backgroundColor: '#284677' }}
      >
        {action}
      </button>
    </div>
  )
}

function StateNotProduct() {
  return (
    <div className="text-center py-2">
      <p className="text-sm text-gray-500">Open a product page on Amazon to start comparing.</p>
    </div>
  )
}

function StateNonAmazon() {
  return (
    <div>
      <h2 className="text-base font-semibold text-gray-900 mb-4">Deep Match works on Amazon</h2>
      <div className="space-y-3 mb-4">
        <Step num="1" text="Browse a product on Amazon" />
        <Step num="2" text="We look for a similar item for less" />
        <Step num="3" text="A banner alerts you if it's cheaper" />
      </div>
      <p className="text-xs text-gray-500 mb-4">Supported: amazon.com · amazon.ca. Item links are affiliate links: we may earn a commission, at no extra cost to you.</p>
      <a
        href="https://www.amazon.com"
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full text-center py-2.5 rounded-lg text-white font-medium text-sm"
        style={{ backgroundColor: '#3A5FA8' }}
      >
        Open Amazon
      </a>
    </div>
  )
}

function Step({ num, text }: { num: string; text: string }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0"
        style={{ backgroundColor: '#E3E9F4', color: '#284677' }}
      >
        {num}
      </span>
      <span className="text-sm text-gray-600">{text}</span>
    </div>
  )
}

function StatePaused() {
  return (
    <div className="text-center py-2">
      <p className="text-base font-semibold text-gray-900">Deep Match is paused</p>
      <p className="mt-2 text-sm text-gray-400">Toggle on to find cheaper prices while you shop.</p>
    </div>
  )
}

export default App
