import { useState } from 'react'
import { Cloud, KeyRound, LogOut, RefreshCw, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AuthFailure } from './types'
import type { useSync } from './useSync'

interface Props {
  sync: ReturnType<typeof useSync>
  language: string
  onSignOut: () => Promise<void>
  onDeleteAccount: () => Promise<void>
}

const REVEAL_KEY = 'pesadrama-account'

/**
 * Cloud sync is private: everyone else uses the app without an account, on one device.
 * Opening the site with #account reveals the sign-in form in that browser. This only
 * hides the form; access is enforced by the server, where registration is closed.
 */
function isRevealed() {
  if (window.location.hash === '#account') localStorage.setItem(REVEAL_KEY, '1')
  return localStorage.getItem(REVEAL_KEY) === '1'
}

/** Settings card: email sign-in and sync status. */
export function AccountCard({ sync, language, onSignOut, onDeleteAccount }: Props) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!sync.enabled || (!sync.user && !isRevealed())) return null

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof AuthFailure ? t(`authError.${failure.reason}`) : failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  const submitSignIn = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await sync.signIn(email.trim(), password)
      setPassword('')
    })
  }

  const createAccount = (form: HTMLFormElement | null) => {
    if (!form?.reportValidity()) return
    void run(async () => {
      if (await sync.signUp(email.trim(), password) === 'confirm') setNotice(t('confirmEmail', { email: email.trim() }))
      else setPassword('')
    })
  }

  const sendLink = () => void run(async () => {
    await sync.sendSignInLink(email.trim())
    setNotice(t('linkSent', { email: email.trim() }))
  })

  const submitNewPassword = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await sync.setPassword(password)
      setPassword('')
      setChangingPassword(false)
      setNotice(t('passwordSaved'))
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
          <button className="button secondary" disabled={busy} onClick={() => { setPassword(''); setChangingPassword(!changingPassword) }}><KeyRound size={15} />{t('setPassword')}</button>
          <button className="button secondary" disabled={busy} onClick={() => void run(onSignOut)}><LogOut size={15} />{t('signOut')}</button>
          <button className="button danger" disabled={busy} onClick={() => void run(onDeleteAccount)}><Trash2 size={15} />{t('deleteAccount')}</button>
        </div>
        {changingPassword && <form className="account-form account-password" onSubmit={submitNewPassword}>
          <input type="password" aria-label={t('newPassword')} placeholder={t('newPassword')} autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
          <button className="button primary" disabled={busy}>{t('save')}</button>
        </form>}
      </> : <>
        <p className="privacy-note">{t('accountHint')}</p>
        <form className="account-form" onSubmit={submitSignIn}>
          <input type="email" aria-label="Email" placeholder="Email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <input type="password" aria-label={t('password')} placeholder={t('password')} autoComplete="current-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
          <button className="button primary" disabled={busy}>{t('signIn')}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={(event) => createAccount(event.currentTarget.form)}>{t('signUp')}</button>
        </form>
        <button type="button" className="text-button account-link" disabled={busy || !email.trim()} onClick={sendLink}>{t('forgotPassword')}</button>
      </>}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {error && <p className="account-error" role="alert">{error}</p>}
    </div>
  )
}
