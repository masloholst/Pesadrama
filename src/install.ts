import { useSyncExternalStore } from 'react'

/** Chromium-only event; not in the DOM typings. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}

let promptEvent: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const setPrompt = (event: InstallPromptEvent | null) => {
  promptEvent = event
  listeners.forEach((listener) => listener())
}

// Registered on import: the browser fires this once, possibly before the first render.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  setPrompt(event as InstallPromptEvent)
})
window.addEventListener('appinstalled', () => setPrompt(null))

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

// iPadOS reports itself as a Mac, but Macs have no touch screen.
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

/** `button`: can install in one tap; `ios`: only by hand from the Share menu; `none`: installed or unsupported. */
export function useInstall() {
  const event = useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => promptEvent)
  const mode: 'button' | 'ios' | 'none' = isInstalled() ? 'none' : event ? 'button' : isIos() ? 'ios' : 'none'
  const install = async () => {
    if (!event) return
    setPrompt(null) // an event can be used only once
    await event.prompt()
  }
  return { mode, install }
}
