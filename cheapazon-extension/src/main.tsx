import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Opened as a tab after installation instead of as the popup.
if (location.hash === '#welcome') {
  document.body.style.cssText = 'width:360px;margin:48px auto;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 10px 30px rgb(0 0 0 / .08)'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
