import { useState } from 'react'
import { Bookmark, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { errorText } from './errorText'
import type { SyncBackend } from './sync/types'

/** Turns a made picture into a reference of its theme, with her note on what she likes in it. */
export function MakeReference({ cloud, image, theme, kept, onKept }: {
  cloud: SyncBackend; image: number; theme: number | undefined; kept: boolean; onKept: () => void
}) {
  const { t } = useTranslation()
  const [writing, setWriting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  if (kept) return <span className="later-saved"><Check aria-hidden="true" />{t('keptAsReference')}</span>
  if (theme === undefined) return null
  if (!writing) return <button type="button" className="button secondary" onClick={() => setWriting(true)}><Bookmark aria-hidden="true" />{t('makeReference')}</button>

  const save = async () => {
    setBusy(true)
    setStatus('')
    try {
      await cloud.keepAsReference(image, theme, note.trim())
      setWriting(false)
      onKept()
    } catch (error) { setStatus(errorText(error)) } finally { setBusy(false) }
  }
  return <div className="make-reference">
    <textarea className="reference-role" rows={3} value={note} maxLength={1000} autoFocus
      placeholder={t('referenceLikes')} aria-label={t('referenceLikes')} onChange={(event) => setNote(event.target.value)} />
    <span className="daily-image-actions">
      <button type="button" className="button secondary" onClick={() => setWriting(false)}>{t('cancel')}</button>
      <button type="button" className="button primary" disabled={busy} onClick={() => void save()}><Bookmark aria-hidden="true" />{busy ? t('searchLoading') : t('makeReference')}</button>
    </span>
    {status && <p className="tasks-empty" role="status">{status}</p>}
  </div>
}
