import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installEnglishValidation } from './validationMessages'
import { startAutoUpdate } from './autoUpdate'
import { watchVisibleHeight } from './visibleHeight'

startAutoUpdate()
installEnglishValidation()
watchVisibleHeight()

// Ask the browser to keep the journal: without this, IndexedDB is "best effort" storage
// that can be evicted under storage pressure (and Safari clears it after 7 days without a visit).
void navigator.storage?.persist?.().catch(() => false)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
