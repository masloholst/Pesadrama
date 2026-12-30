import { useEffect, useState } from 'react'
import { ArrowLeft, Download, RefreshCw, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MakeReference } from './MakeReference'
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
  /** How many pictures each theme shows, by theme id. */
  const [shown, setShown] = useState<Record<string, number>>({})
  const [open, setOpen] = useState<GalleryItem | null>(null)
  const [status, setStatus] = useState('')
  /** The picture being dragged to another place. */
  const [dragged, setDragged] = useState<number | null>(null)
  /** Raised by Refresh, to read the gallery again (new ChatGPT schemes come in while it is open). */
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    cloud.getGallery().then((list) => { if (live) { setItems(list); setStatus('') } }).catch((error: unknown) => { if (live) { setItems([]); setStatus(errorText(error)) } })
    cloud.getImageThemes().then((list) => { if (live) setThemes(list) }).catch(() => undefined)
    return () => { live = false }
  }, [cloud, reload])
  // One group per theme, in the order of the themes; pictures of a deleted theme come last.
  const groups = [...themes.map((theme) => String(theme.id)), 'other'].map((key) => {
    const list = (items ?? []).filter((item) => key === 'other' ? !themes.some((theme) => theme.id === item.theme) : String(item.theme) === key)
    return { key, list, visible: list.slice(0, shown[key] ?? PAGE) }
  }).filter((group) => group.list.length > 0)
  const visibleIds = groups.flatMap((group) => group.visible.map((item) => item.id)).join(',')
  useEffect(() => {
    let live = true
    for (const item of (items ?? []).filter((other) => visibleIds.split(',').includes(String(other.id)))) {
      if (srcs[item.id]) continue
      cloud.getGalleryImage(item.id).then((src) => { if (live) setSrcs((all) => ({ ...all, [item.id]: src })) }).catch(() => undefined)
    }
    return () => { live = false }
  }, [cloud, items, visibleIds]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = (item: GalleryItem) => themes.find((theme) => theme.id === item.theme)?.name || t('imageOfDay')
  const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(language, { month: 'short', day: 'numeric' })
  const file = (item: GalleryItem, src: string) => `${name(item)}-${item.day}-${item.source}.${src.slice(11, src.indexOf(';')).replace('jpeg', 'jpg')}`
  const kept = (item: GalleryItem) => {
    const done = { ...item, kept: true }
    setItems((list) => (list ?? []).map((other) => other.id === item.id ? done : other))
    setOpen(done)
  }
  /** Puts a picture into a theme before another picture (or at the end), and saves that theme's order. */
  const move = async (id: number, theme: number, before: number | null) => {
    const item = (items ?? []).find((other) => other.id === id)
    if (!item || before === id) return
    const rest = (items ?? []).filter((other) => other.id !== id)
    const at = before === null ? rest.length : rest.findIndex((other) => other.id === before)
    const next = [...rest.slice(0, at), { ...item, theme }, ...rest.slice(at)]
    setItems(next)
    if (open?.id === id) setOpen({ ...item, theme })
    try { await cloud.orderPictures(theme, next.filter((other) => other.theme === theme).map((other) => other.id)) } catch (error) { setStatus(errorText(error)) }
  }
  const drop = (theme: number | null, before: number | null) => {
    if (dragged !== null && theme !== null) void move(dragged, theme, before)
    setDragged(null)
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
    {!open && <button type="button" className="button secondary gallery-refresh" onClick={() => setReload(reload + 1)}><RefreshCw aria-hidden="true" />{t('refreshGallery')}</button>}
    {status && <p className="tasks-empty" role="status">{status}</p>}
    {open ? <div className="gallery-view">
      {srcs[open.id] ? <img src={srcs[open.id]} alt={open.prompt} /> : <p>{t('searchLoading')}</p>}
      <p><strong>{name(open)}</strong> · {short(open.day)} · {open.label || t(`imageSource_${open.source}`)}</p>
      <details className="prompt-fold"><summary>{t('showPrompt')}</summary><p>{open.prompt}</p></details>
      <div className="edit-actions">
        <button type="button" className="button secondary" onClick={() => setOpen(null)}><ArrowLeft aria-hidden="true" />{t('back')}</button>
        <button type="button" className="button secondary" onClick={() => void remove(open)}><Trash2 aria-hidden="true" />{t('delete')}</button>
        {themes.length > 1 && <select aria-label={t('imageTheme')} value={open.theme ?? ''} onChange={(event) => void move(open.id, Number(event.target.value), (items ?? []).find((other) => other.theme === Number(event.target.value))?.id ?? null)}>
          {open.theme === null && <option value="">{t('imageOfDay')}</option>}
          {themes.map((theme) => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
        </select>}
        <MakeReference key={open.id} cloud={cloud} image={open.id} theme={open.theme ?? themes[0]?.id} kept={open.kept} onKept={() => kept(open)} />
        {srcs[open.id] && <a className="button primary" href={srcs[open.id]} download={file(open, srcs[open.id])}><Download aria-hidden="true" />{t('saveImage')}</a>}
      </div>
    </div> : items === null ? <p className="tasks-empty">{t('searchLoading')}</p> : items.length === 0 ? <p className="tasks-empty">{t('noGallery')}</p> : <>
      <p className="tasks-empty">{t('galleryKeepHint')}</p>
      {groups.map((group) => <section key={group.key} className={`gallery-group${dragged !== null && group.key !== 'other' ? ' gallery-drop' : ''}`}
        onDragOver={(event) => { if (group.key !== 'other') event.preventDefault() }} onDrop={() => drop(group.key === 'other' ? null : Number(group.key), null)}>
        <h3>{group.key === 'other' ? t('imageOfDay') : name(group.list[0])} · {group.list.length}</h3>
        <div className="gallery-grid">{group.visible.map((item) => <div key={item.id} className={`gallery-tile${dragged === item.id ? ' dragging' : ''}`} draggable
          onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; setDragged(item.id) }} onDragEnd={() => setDragged(null)}
          onDragOver={(event) => { if (group.key !== 'other') event.preventDefault() }}
          onDrop={(event) => { event.stopPropagation(); drop(group.key === 'other' ? null : Number(group.key), item.id) }}>
          <button type="button" className="gallery-pick" onClick={() => setOpen(item)} aria-label={`${name(item)} ${short(item.day)}`}>
            {srcs[item.id] && <img src={srcs[item.id]} alt="" draggable={false} />}
            <small>{item.kept && '★ '}{short(item.day)} · {item.label || t(`imageSource_${item.source}`)}</small>
          </button>
          <button type="button" className="gallery-delete" onClick={() => void remove(item)} aria-label={t('delete')} title={t('delete')}><Trash2 size={16} aria-hidden="true" /></button>
        </div>)}</div>
        {group.list.length > group.visible.length && <button type="button" className="add-theme gallery-more"
          onClick={() => setShown({ ...shown, [group.key]: group.visible.length + PAGE })}>{t('showMore')}</button>}
      </section>)}
    </>}
  </div></Backdrop>
}
