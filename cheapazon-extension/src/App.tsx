import { useEffect, useState } from 'react'

type PageState = 'amazon' | 'non-amazon' | 'paused'

function App() {
  const [enabled, setEnabled] = useState(true)
  const [pageState, setPageState] = useState<PageState>('non-amazon')
  const [stats, setStats] = useState<{ dealsFound: number; totalSavingsUSD: number; totalSavingsCAD: number }>({
    dealsFound: 0,
    totalSavingsUSD: 0,
    totalSavingsCAD: 0,
  })

  useEffect(() => {
    chrome.storage.local.get(['enabled', 'dealsFound', 'totalSavingsUSD', 'totalSavingsCAD'], (result) => {
      const isEnabled = result.enabled !== false
      setEnabled(isEnabled)
      setStats({
        dealsFound: Number(result.dealsFound) || 0,
        totalSavingsUSD: Number(result.totalSavingsUSD) || 0,
        totalSavingsCAD: Number(result.totalSavingsCAD) || 0,
      })

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url || ''
        const isAmazon = /amazon\.(com|ca)/.test(url)
        if (!isEnabled) {
          setPageState('paused')
        } else if (isAmazon) {
          setPageState('amazon')
        } else {
          setPageState('non-amazon')
        }
      })
    })
  }, [])

  const handleToggle = () => {
    const newEnabled = !enabled
    setEnabled(newEnabled)
    chrome.storage.local.set({ enabled: newEnabled })

    if (!newEnabled) {
      setPageState('paused')
    } else {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url || ''
        setPageState(/amazon\.(com|ca)/.test(url) ? 'amazon' : 'non-amazon')
      })
    }
  }

  const version = chrome.runtime.getManifest().version
  const isOff = !enabled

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

        {/* Toggle */}
        <button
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
        </button>
      </div>

      <div className="border-t border-gray-100" />

      {/* Body */}
      <div className="px-4 py-4">
        {pageState === 'amazon' && <StateAmazon />}
        {pageState === 'non-amazon' && <StateNonAmazon />}
        {pageState === 'paused' && <StatePaused />}
      </div>

      {/* Stats */}
      <div className="border-t border-gray-100" />
      <div className="px-4 py-3">
        {stats.dealsFound > 0 ? (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>💰</span>
            <span>
              {stats.dealsFound} deals found
              {stats.totalSavingsUSD > 0 && ` · Saved $${stats.totalSavingsUSD.toFixed(2)} USD`}
              {stats.totalSavingsCAD > 0 && ` · Saved $${stats.totalSavingsCAD.toFixed(2)} CAD`}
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

function StateAmazon() {
  return (
    <div>
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium" style={{ backgroundColor: '#dcfce7', color: '#166534' }}>
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: '#16a34a' }} />
        Active on this page
      </span>
      <p className="mt-3 text-sm text-gray-500 leading-relaxed">
        We're watching this page. If it's cheaper on AliExpress, a banner will pop up.
      </p>
    </div>
  )
}

function StateNonAmazon() {
  return (
    <div>
      <h2 className="text-base font-semibold text-gray-900 mb-4">Deep Match works on Amazon</h2>

      <div className="space-y-3 mb-4">
        <Step num="1" text="Browse a product on Amazon" />
        <Step num="2" text="We auto-compare it on AliExpress" />
        <Step num="3" text="A banner alerts you if it's cheaper" />
      </div>

      <p className="text-xs text-gray-400 mb-4">Supported: amazon.com · amazon.ca</p>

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
