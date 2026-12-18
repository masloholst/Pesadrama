import { useState } from 'react'
import { Cloud, LogOut, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { useSync } from './useSync'

interface Props {
  sync: ReturnType<typeof useSync>
  language: string
  onSignOut: () => Promise<void>
}

/** Settings card: email-code sign-in and sync status. Hidden when no cloud backend is configured. */
export function AccountCard({ sync, language, onSignOut }: Props) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!sync.enabled) return null

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  const submitEmail = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await sync.requestCode(email.trim())
      setCodeSent(true)
    })
  }

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await sync.verifyCode(email.trim(), code.trim())
      setCode('')
      setCodeSent(false)
    })
  }

  const statusText = () => {
    if (sync.status === 'syncing') return t('syncing')
    if (sync.status === 'offline') return t('syncOffline')
    if (sync.status === 'error') return t('syncError', { message: sync.error })
    if (sync.pendingCount) return t('syncPending', { total: sync.pendingCount })
    if (!sync.lastSyncedAt) return t('syncing')
    return t('synced', { time: new Date(sync.lastSyncedAt).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })
  }

  return (
    <div className="setting-card account-card">
      <h2><Cloud size={16} aria-hidden="true" />{t('account')}</h2>
      {sync.user ? <>
        <p className="privacy-note">{t('signedInAs', { email: sync.user.email ?? '' })}<br />{statusText()}</p>
        <div className="settings-actions">
          <button className="button secondary" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}><RefreshCw size={15} />{t('syncNow')}</button>
          <button className="button secondary" disabled={busy} onClick={() => void run(onSignOut)}><LogOut size={15} />{t('signOut')}</button>
        </div>
      </> : <>
        <p className="privacy-note">{codeSent ? t('codeSent', { email: email.trim() }) : t('accountHint')}</p>
        {codeSent
          ? <form className="account-form" onSubmit={submitCode}>
              <input aria-label={t('code')} placeholder={t('code')} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" autoFocus required value={code} onChange={(event) => setCode(event.target.value.replace(/\s/g, ''))} />
              <button className="button primary" disabled={busy || !code}>{t('signIn')}</button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => { setCodeSent(false); setCode(''); setError('') }}>{t('changeEmail')}</button>
            </form>
          : <form className="account-form" onSubmit={submitEmail}>
              <input type="email" aria-label="Email" placeholder="Email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              <button className="button primary" disabled={busy || !email.trim()}>{t('sendCode')}</button>
            </form>}
      </>}
      {error && <p className="account-error" role="alert">{error}</p>}
    </div>
  )
}
