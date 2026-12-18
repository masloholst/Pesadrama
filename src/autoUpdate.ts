import { registerSW } from 'virtual:pwa-register'

const STARTUP_WINDOW_MS = 10000

/** True while a reload would lose something the user typed or interrupt an open dialog. */
function hasUnsavedInput() {
  if (document.querySelector('.welcome-backdrop')) return true
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.composer-form textarea, .account-form input')
  return [...fields].some((field) => field.value !== '')
}

/**
 * Installs new versions without asking: right after launch, or when the app goes to
 * the background. Never reloads while there is unsaved input; it retries next time.
 */
export function startAutoUpdate() {
  const startedAt = Date.now()
  let ready = false
  let registration: ServiceWorkerRegistration | undefined

  const applyIfSafe = () => {
    if (ready && !hasUnsavedInput()) void update()
  }
  const update = registerSW({
    immediate: true,
    onRegisteredSW: (_url, registered) => { registration = registered },
    onNeedRefresh: () => {
      ready = true
      if (document.visibilityState === 'hidden' || Date.now() - startedAt < STARTUP_WINDOW_MS) applyIfSafe()
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') applyIfSafe()
    // An installed app can stay open for days, so look for new versions on every return.
    else void registration?.update().catch(() => undefined)
  })
}
