import { useEffect, useState } from 'react'
import { ArrowLeft, Bookmark, Check, Download, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import type { GalleryItem, ImageTheme, SyncBackend } from './sync/types'

const PAGE = 12

/** Every picture of the day made so far, newest first; the pictures load a page at a time. */
export function GalleryDialog({ cloud, language, onClose }: { cloud: SyncBackend; language: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [items, setItems] = useState<GalleryItem[] | null>(null)
  const [themes, setThemes] = useState<ImageTheme[]>([])
  const [srcs, setSrcs] = useState<Record<number, string>>({})
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState<GalleryItem | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let live = true
    cloud.getGallery().then((list) => { if (live) setItems(list) }).catch((error: unknown) => { if (live) { setItems([]); setStatus(errorText(error)) } })
    cloud.getImageThemes().then((list) => { if (live) setThemes(list) }).catch(() => undefined)
    return () => { live = false }
  }, [cloud])
  useEffect(() => {
    let live = true
    for (const item of (items ?? []).slice(0, shown)) {
      if (srcs[item.id]) continue
      cloud.getGalleryImage(item.id).then((src) => { if (live) setSrcs((all) => ({ ...all, [item.id]: src })) }).catch(() => undefined)
    }
    return () => { live = false }
  }, [cloud, items, shown]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = (item: GalleryItem) => themes.find((theme) => theme.id === item.theme)?.name || t('imageOfDay')
  const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(language, { month: 'short', day: 'numeric' })
  const file = (item: GalleryItem, src: string) => `${name(item)}-${item.day}-${item.source}.${src.slice(11, src.indexOf(';')).replace('jpeg', 'jpg')}`
  const keep = async (item: GalleryItem) => {
    const theme = item.theme ?? themes[0]?.id
    if (theme === undefined) return
    try {
      await cloud.keepAsReference(item.id, theme)
      const kept = { ...item, kept: true }
      setItems((list) => (list ?? []).map((other) => other.id === item.id ? kept : other))
      setOpen(kept)
    } catch (error) { setStatus(errorText(error)) }
  }
  const remove = async (item: GalleryItem) => {
    if (!await askConfirm(t('deleteImageConfirm'), t('delete'))) return
    try {
      await cloud.deleteGalleryImage(item.id)
      setItems((list) => (list ?? []).filter((other) => other.id !== item.id))
      setOpen(null)
    } catch (error) { setStatus(errorText(error)) }
  }

  return <Backdrop onClose={onClose}><div className="edit-card applications-dialog" role="dialog" aria-modal="true" aria-labelledby="gallery-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="gallery-title">{t('gallery')}</h2>
    {status && <p className="tasks-empty" role="status">{status}</p>}
    {open ? <div className="gallery-view">
      {srcs[open.id] ? <img src={srcs[open.id]} alt={open.prompt} /> : <p>{t('searchLoading')}</p>}
      <p><strong>{name(open)}</strong> · {short(open.day)} · {t(`imageSource_${open.source}`)}</p>
      <details className="prompt-fold"><summary>{t('showPrompt')}</summary><p>{open.prompt}</p></details>
      <div className="edit-actions">
        <button type="button" className="button secondary" onClick={() => setOpen(null)}><ArrowLeft aria-hidden="true" />{t('back')}</button>
        <button type="button" className="button secondary" onClick={() => void remove(open)}><Trash2 aria-hidden="true" />{t('delete')}</button>
        {open.kept ? <span className="later-saved"><Check aria-hidden="true" />{t('keptAsReference')}</span>
          : <button type="button" className="button secondary" onClick={() => void keep(open)}><Bookmark aria-hidden="true" />{t('makeReference')}</button>}
        {srcs[open.id] && <a className="button primary" href={srcs[open.id]} download={file(open, srcs[open.id])}><Download aria-hidden="true" />{t('saveImage')}</a>}
      </div>
    </div> : items === null ? <p className="tasks-empty">{t('searchLoading')}</p> : items.length === 0 ? <p className="tasks-empty">{t('noGallery')}</p> : <>
      <p className="tasks-empty">{t('galleryKeepHint')}</p>
      <div className="gallery-grid">{items.slice(0, shown).map((item) => <button key={item.id} type="button" onClick={() => setOpen(item)} aria-label={`${name(item)} ${short(item.day)}`}>
        {srcs[item.id] && <img src={srcs[item.id]} alt="" />}
        <small>{item.kept && '★ '}{name(item)} · {short(item.day)}</small>
      </button>)}</div>
      {items.length > shown && <button type="button" className="add-theme gallery-more" onClick={() => setShown(shown + PAGE)}>{t('showMore')}</button>}
    </>}
  </div></Backdrop>
}
