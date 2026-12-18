import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startAutoUpdate } from './autoUpdate'

startAutoUpdate()

// Ask the browser to keep the journal: without this, IndexedDB is "best effort" storage
// that can be evicted under storage pressure (and Safari clears it after 7 days without a visit).
void navigator.storage?.persist?.().catch(() => false)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
