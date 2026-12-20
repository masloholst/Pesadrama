import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import type { Tag } from './types'

interface Props {
  tags: Tag[]
  onAdd: () => void
  /** Opens the options of a tag: name and pin. */
  onEdit: (tag: Tag) => void
  onDelete: (tag: Tag) => void
  onClose: () => void
}

export function TagsDialog({ tags, onAdd, onEdit, onDelete, onClose }: Props) {
  const { t } = useTranslation()
  return <Backdrop onClose={onClose}><div className="edit-card tasks-dialog" role="dialog" aria-modal="true" aria-labelledby="tags-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('closeTags')}><X size={18} /></button>
    <h2 id="tags-title">{t('diaryTags')}</h2>
    {!tags.length && <p className="tasks-empty">{t('noTags')}</p>}
    <ul>{tags.map((tag) => <li key={tag.id}>
      <div><strong>{tag.pinned && '★ '}{tag.name}</strong></div>
      <button type="button" aria-label={`${t('edit')} ${tag.name}`} onClick={() => onEdit(tag)}><Pencil /></button>
      <button type="button" aria-label={`${t('delete')} ${tag.name}`} onClick={() => onDelete(tag)}><Trash2 /></button>
    </li>)}</ul>
    <button type="button" className="safety-button primary" onClick={onAdd}><Plus aria-hidden="true" />{t('createTag')}</button>
  </div></Backdrop>
}
