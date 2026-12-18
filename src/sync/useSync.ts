import { useCallback, useEffect, useRef, useState } from 'react'
import { countPending, deleteAccountAndClear, signOutAndClear, syncOnce } from './engine'
import type { AuthUser, Consent, SyncBackend } from './types'

export type SyncStatus = 'signedOut' | 'idle' | 'syncing' | 'offline' | 'error'

const PUSH_DELAY_MS = 1500
const POLL_INTERVAL_MS = 60000

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

/**
 * Keeps the local journal in sync with the backend while a user is signed in:
 * on sign-in, after local edits (debounced), when the app comes back online or
 * to the foreground, and once a minute while visible.
 */
export function useSync(backend: SyncBackend | null, onDataChanged: () => Promise<void>) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<SyncStatus>('signedOut')
  const [error, setError] = useState('')
  const [pendingCount, setPendingCount] = useState(0)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [googleAvailable, setGoogleAvailable] = useState(false)
  const userRef = useRef<AuthUser | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const onDataChangedRef = useRef(onDataChanged)

  useEffect(() => {
    onDataChangedRef.current = onDataChanged
  })

  const syncNow = useCallback(async () => {
    const current = userRef.current
    if (!backend || !current) return
    if (!navigator.onLine) {
      setStatus('offline')
      setPendingCount(await countPending())
      return
    }
    setStatus('syncing')
    try {
      const { changed } = await syncOnce(backend, current)
      if (changed) await onDataChangedRef.current()
      // Ignore the result if the user signed out meanwhile.
      if (userRef.current?.id !== current.id) return
      setStatus('idle')
      setError('')
      setLastSyncedAt(Date.now())
    } catch (failure) {
      setStatus(navigator.onLine ? 'error' : 'offline')
      setError(errorText(failure))
    }
    setPendingCount(await countPending())
  }, [backend])

  /** Call after a local edit: sends it shortly, batching quick successive edits. */
  const schedule = useCallback(() => {
    if (!backend || !userRef.current) return
    void countPending().then(setPendingCount)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void syncNow(), PUSH_DELAY_MS)
  }, [backend, syncNow])

  useEffect(() => {
    if (!backend) return
    return backend.onAuthChange((nextUser) => {
      const previousId = userRef.current?.id
      userRef.current = nextUser
      setUser(nextUser)
      if (!nextUser) {
        setStatus('signedOut')
      } else if (nextUser.id !== previousId) {
        // Deferred: backends may hold an auth lock while notifying listeners.
        window.setTimeout(() => void syncNow(), 0)
      }
    })
  }, [backend, syncNow])

  useEffect(() => {
    if (!backend) return
    const onVisible = () => { if (document.visibilityState === 'visible') void syncNow() }
    const onOnline = () => void syncNow()
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(onVisible, POLL_INTERVAL_MS)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
      window.clearTimeout(timerRef.current)
    }
  }, [backend, syncNow])

  useEffect(() => {
    void backend?.isGoogleAvailable().then(setGoogleAvailable).catch(() => undefined)
  }, [backend])

  const leave = useCallback(async (action: (backend: SyncBackend) => Promise<void>) => {
    if (!backend) return
    window.clearTimeout(timerRef.current)
    await action(backend)
    userRef.current = null
    setUser(null)
    setStatus('signedOut')
    setPendingCount(0)
    setLastSyncedAt(null)
    await onDataChangedRef.current()
  }, [backend])

  return {
    enabled: backend !== null,
    user,
    status,
    error,
    pendingCount,
    lastSyncedAt,
    syncNow,
    schedule,
    signOut: () => leave(signOutAndClear),
    deleteAccount: () => leave(deleteAccountAndClear),
    googleAvailable,
    signInWithGoogle: (consent: Consent) => backend!.signInWithGoogle(consent),
    signIn: (email: string, password: string) => backend!.signIn(email, password),
    signUp: (email: string, password: string, consent: Consent) => backend!.signUp(email, password, consent),
    sendSignInLink: (email: string) => backend!.sendSignInLink(email),
    setPassword: (password: string) => backend!.setPassword(password),
  }
}
