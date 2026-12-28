import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import type { ImageReference, SyncBackend } from './sync/types'

const MAX_SIDE = 1280
const MAX_REFERENCES = 12
/** A picture made smaller and turned into JPEG base64 (without the data: prefix), so it fits in the cloud. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
}

/** Private reference pictures: the image of the day follows their look. */
export function ImageReferences({ cloud, theme }: { cloud: SyncBackend; theme: number }) {
  const { t } = useTranslation()
  const [references, setReferences] = useState<ImageReference[] | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [zoomed, setZoomed] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = () => cloud.getImageReferences(theme).then(setReferences).catch((error: Error) => { setReferences([]); setStatus(error.message) })
  useEffect(() => { void load() }, [cloud, theme]) // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setStatus('')
    try {
      const room = MAX_REFERENCES - (references?.length ?? 0)
      for (const file of [...files].slice(0, Math.max(0, room))) await cloud.addImageReference(theme, file.name.slice(0, 200), 'image/jpeg', await shrink(file))
      if (files.length > room) setStatus(t('referencesLimit', { count: MAX_REFERENCES }))
      await load()
    } catch (error) {
      setStatus(errorText(error))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const setRole = async (reference: ImageReference, role: string) => {
    const value = role.trim().slice(0, 1000)
    if (value === reference.role) return
    setReferences((list) => list?.map((other) => other.id === reference.id ? { ...other, role: value } : other) ?? null)
    try { await cloud.setReferenceRole(reference.id, value) } catch (error) { setStatus(errorText(error)) }
  }
  const remove = async (reference: ImageReference) => {
    if (!await askConfirm(t('deleteReferenceConfirm'), t('delete'))) return
    try { await cloud.deleteImageReference(reference.id); await load() } catch (error) { setStatus(errorText(error)) }
  }

  const open = references?.find((reference) => reference.id === zoomed)

  return <div className="image-references">
    <h3>{t('references')}</h3>
    {references && references.length > 0 && <div className="reference-grid">{references.map((reference) => <figure key={reference.id}>
      <button type="button" className="reference-open" aria-label={t('zoomReference')} onClick={() => setZoomed(reference.id)}><img src={reference.src} alt={reference.name} /></button>
      <button type="button" className="reference-delete" aria-label={`${t('delete')} ${reference.name}`} onClick={() => void remove(reference)}><X aria-hidden="true" /></button>
      <textarea key={reference.role} className="reference-role" rows={2} defaultValue={reference.role} placeholder={t('referenceFor')} aria-label={t('referenceFor')}
        maxLength={1000} onBlur={(event) => void setRole(reference, event.target.value)} />
    </figure>)}</div>}
    {open && <div className="reference-zoom" role="dialog" aria-modal="true" aria-label={open.name} onClick={(event) => { if (event.target === event.currentTarget) setZoomed(null) }}>
      <button type="button" className="reference-zoom-close" aria-label={t('close')} onClick={() => setZoomed(null)}><X aria-hidden="true" /></button>
      <img src={open.src} alt={open.name} />
      <textarea key={open.id} className="reference-role" rows={3} defaultValue={open.role} placeholder={t('referenceLikes')} aria-label={t('referenceLikes')}
        maxLength={1000} onBlur={(event) => void setRole(open, event.target.value)} />
    </div>}
    {references && references.length > 0 && <p className="tasks-empty">{t('referenceRolesHint')}</p>}
    <input ref={input} type="file" accept="image/*" multiple hidden onChange={(event) => void upload(event.target.files)} />
    <button type="button" className="button secondary" disabled={busy || references === null || references.length >= MAX_REFERENCES} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" />{busy ? t('searchLoading') : t('addReferences')}</button>
    {status && <p className="tasks-empty" role="status">{status}</p>}
  </div>
}
