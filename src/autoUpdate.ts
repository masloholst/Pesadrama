import { registerSW } from 'virtual:pwa-register'

/** Right after the app is opened or brought back, a reload does not interrupt anything yet. */
const OPENING_WINDOW_MS = 10000

/** True while a reload would lose something the user typed or interrupt an open dialog. */
function hasUnsavedInput() {
  if (document.querySelector('.welcome-backdrop, .diary-line:focus')) return true
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.composer-form textarea, .account-form input')
  return [...fields].some((field) => field.value !== '')
}

/**
 * Installs new versions without asking: right after launch or return from the
 * background, or when the app goes to the background. Never reloads while there is unsaved input; it retries next time.
 */
export function startAutoUpdate() {
  let openedAt = Date.now()
  let reloading = false
  let ready = false
  let registration: ServiceWorkerRegistration | undefined

  const applyIfSafe = () => {
    if (!ready || reloading || hasUnsavedInput()) return
    reloading = true
    // The plugin reloads only pages that were controlled from the start; this covers the rest.
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
    void update()
  }
  const update = registerSW({
    immediate: true,
    onRegisteredSW: (_url, registered) => { registration = registered },
    onNeedRefresh: () => {
      ready = true
      if (document.visibilityState === 'hidden' || Date.now() - openedAt < OPENING_WINDOW_MS) applyIfSafe()
    },
  })
  document.addEventListener('visibilitychange', () => {
    // Android may freeze the app before this finishes, so it is tried again on return.
    if (document.visibilityState === 'visible') openedAt = Date.now()
    applyIfSafe()
    // An installed app can stay open for days, so look for new versions on every return.
    if (document.visibilityState === 'visible') void registration?.update().catch(() => undefined)
  })
}
