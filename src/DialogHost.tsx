import { useEffect, useSyncExternalStore } from 'react'
import { Pin, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { getDialog, subscribeDialog, type DialogRequest } from './dialogStore'

const cancel = (dialog: DialogRequest) => dialog.kind === 'confirm' ? dialog.resolve(false) : dialog.resolve(null)

/** Renders the dialog opened with askConfirm or askTagAction. */
export function DialogHost() {
  const { t } = useTranslation()
  const dialog = useSyncExternalStore(subscribeDialog, getDialog)

  useEffect(() => {
    if (!dialog) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(dialog) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog])

  if (!dialog) return null
  if (dialog.kind === 'confirm') return <Backdrop key={dialog.kind} onClose={() => cancel(dialog)}>
    <div className="edit-card confirm-dialog" role="alertdialog" aria-modal="true" aria-describedby="confirm-message">
      <p id="confirm-message">{dialog.message}</p>
      <div className="edit-actions">
        <button type="button" className="button secondary" autoFocus onClick={() => dialog.resolve(false)}>{t('cancel')}</button>
        <button type="button" className="button danger" onClick={() => dialog.resolve(true)}>{dialog.action}</button>
      </div>
    </div>
  </Backdrop>

  return <Backdrop key={dialog.kind} onClose={() => cancel(dialog)}>
    <form className="edit-card" role="dialog" aria-modal="true" aria-labelledby="tag-options-title" onSubmit={(event) => {
      event.preventDefault()
      const name = String(new FormData(event.currentTarget).get('name') || '').trim()
      dialog.resolve(name ? { type: 'save', name } : null)
    }}>
      <button type="button" className="modal-close" onClick={() => dialog.resolve(null)} aria-label={t('cancel')}><X size={18} /></button>
      <h2 id="tag-options-title">{t('editTag')}</h2>
      <label>{t('tagName')}<input name="name" defaultValue={dialog.tag.name} required /></label>
      <div className="tag-options">
        <button type="button" className="button secondary" onClick={() => dialog.resolve({ type: 'pin' })}><Pin size={18} />{t(dialog.tag.pinned ? 'unpinTag' : 'pinTag')}</button>
        {/* Diary tags are deleted only in the tag settings. */}
        {dialog.tag.category !== 'diary' && <button type="button" className="button danger" onClick={() => dialog.resolve({ type: 'delete' })}><Trash2 size={18} />{t('delete')}</button>}
      </div>
      <div className="edit-actions"><button type="button" className="button secondary" onClick={() => dialog.resolve(null)}>{t('cancel')}</button><button className="button primary">{t('save')}</button></div>
    </form>
  </Backdrop>
}
