/**
 * Visitor preview: lets the signed-in owner see the app as someone without an account.
 * It runs on a separate, empty journal with cloud sync off, so nothing done here
 * touches the owner's data. The flag lives in sessionStorage: closing the app ends it.
 */
const PREVIEW_KEY = 'pesadrama-preview'

export const isPreview = typeof window !== 'undefined' && window.sessionStorage.getItem(PREVIEW_KEY) === '1'

/** Keeps preview data apart from the owner's: databases and localStorage keys get this suffix. */
export const storageName = (name: string) => isPreview ? `${name}-preview` : name

export async function togglePreview() {
  if (isPreview) {
    window.sessionStorage.removeItem(PREVIEW_KEY)
  } else {
    // Every preview starts like a first visit.
    const { default: Dexie } = await import('dexie')
    await Dexie.delete('pesadrama-preview')
    for (const key of ['pesadrama-last-backup-preview', 'pesadrama-backup-snoozed-preview']) window.localStorage.removeItem(key)
    for (const key of Object.keys(window.localStorage)) if (/^pesadrama-view-.*-preview$/.test(key)) window.localStorage.removeItem(key)
    window.sessionStorage.setItem(PREVIEW_KEY, '1')
  }
  // The database and the cloud client are chosen at startup.
  window.location.reload()
}
