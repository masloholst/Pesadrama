import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import type { SyncBackend } from './sync/types'

const PROMPT_LIMIT = 4000

/** Instructions for the daily open-call search, kept in the cloud where the search reads them. */
export function SearchSettings({ cloud, onClose }: { cloud: SyncBackend | null; onClose: () => void }) {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getSearchPrompt().then((text) => { if (live) setPrompt(text) }).catch((error: Error) => { if (live) { setPrompt(''); setStatus(error.message) } })
    return () => { live = false }
  }, [cloud])

  const save = async () => {
    if (!cloud || prompt === null) return
    setSaving(true)
    try {
      await cloud.saveSearchPrompt(prompt.trim())
      setStatus(t('searchSaved'))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return <Backdrop onClose={onClose}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title"
    onSubmit={(event) => { event.preventDefault(); void save() }}>
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="search-title">{t('searchSettings')}</h2>
    <p className="tasks-empty">{t(cloud ? 'searchHelp' : 'searchSignIn')}</p>
    {cloud && <textarea value={prompt ?? ''} disabled={prompt === null} maxLength={PROMPT_LIMIT} rows={7} aria-label={t('searchSettings')}
      placeholder={prompt === null ? t('searchLoading') : t('searchPlaceholder')} onChange={(event) => { setPrompt(event.target.value); setStatus('') }} />}
    {status && <p className="tasks-empty" role="status">{status}</p>}
    <div className="edit-actions">
      <button type="button" className="button secondary" onClick={onClose}>{t('cancel')}</button>
      {cloud && <button className="button primary" disabled={prompt === null || saving}>{t('save')}</button>}
    </div>
  </form></Backdrop>
}
