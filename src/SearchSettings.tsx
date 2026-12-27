import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { ImageReferences } from './ImageReferences'
import type { PromptKind, SyncBackend } from './sync/types'

const PROMPT_LIMIT = 4000

/** Instructions for a daily cloud job (the open-call search or the image of the day), kept in the cloud where it reads them. */
export function SearchSettings({ cloud, onClose, kind = 'search' }: { cloud: SyncBackend | null; onClose: () => void; kind?: PromptKind }) {
  const { t } = useTranslation()
  const key = (name: string) => (kind === 'image' ? 'image' : 'search') + name
  const [prompt, setPrompt] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getSearchPrompt(kind).then((text) => { if (live) setPrompt(text) }).catch((error: Error) => { if (live) { setPrompt(''); setStatus(error.message) } })
    return () => { live = false }
  }, [cloud, kind])

  const save = async () => {
    if (!cloud || prompt === null) return
    setSaving(true)
    try {
      await cloud.saveSearchPrompt(prompt.trim(), kind)
      setStatus(t(key('Saved')))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return <Backdrop onClose={onClose}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title"
    onSubmit={(event) => { event.preventDefault(); void save() }}>
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="search-title">{t(key('Settings'))}</h2>
    <p className="tasks-empty">{t(cloud ? key('Help') : 'searchSignIn')}</p>
    {cloud && <textarea value={prompt ?? ''} disabled={prompt === null} maxLength={PROMPT_LIMIT} rows={7} aria-label={t(key('Settings'))}
      placeholder={prompt === null ? t('searchLoading') : t(key('Placeholder'))} onChange={(event) => { setPrompt(event.target.value); setStatus('') }} />}
    {status && <p className="tasks-empty" role="status">{status}</p>}
    {cloud && kind === 'image' && <ImageReferences cloud={cloud} />}
    <div className="edit-actions">
      <button type="button" className="button secondary" onClick={onClose}>{t('cancel')}</button>
      {cloud && <button className="button primary" disabled={prompt === null || saving}>{t('save')}</button>}
    </div>
  </form></Backdrop>
}
