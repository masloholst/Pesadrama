import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { askConfirm } from './dialogStore'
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
export function ImageReferences({ cloud }: { cloud: SyncBackend }) {
  const { t } = useTranslation()
  const [references, setReferences] = useState<ImageReference[] | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = () => cloud.getImageReferences().then(setReferences).catch((error: Error) => { setReferences([]); setStatus(error.message) })
  useEffect(() => { void load() }, [cloud]) // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setStatus('')
    try {
      const room = MAX_REFERENCES - (references?.length ?? 0)
      for (const file of [...files].slice(0, Math.max(0, room))) await cloud.addImageReference(file.name.slice(0, 200), 'image/jpeg', await shrink(file))
      if (files.length > room) setStatus(t('referencesLimit', { count: MAX_REFERENCES }))
      await load()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const remove = async (reference: ImageReference) => {
    if (!await askConfirm(t('deleteReferenceConfirm'), t('delete'))) return
    try { await cloud.deleteImageReference(reference.id); await load() } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
  }

  return <div className="image-references">
    <h3>{t('references')}</h3>
    <p className="tasks-empty">{t('referencesHelp')}</p>
    {references && references.length > 0 && <div className="reference-grid">{references.map((reference) => <figure key={reference.id}>
      <img src={reference.src} alt={reference.name} />
      <button type="button" aria-label={`${t('delete')} ${reference.name}`} onClick={() => void remove(reference)}><X aria-hidden="true" /></button>
    </figure>)}</div>}
    <input ref={input} type="file" accept="image/*" multiple hidden onChange={(event) => void upload(event.target.files)} />
    <button type="button" className="button secondary" disabled={busy || references === null || references.length >= MAX_REFERENCES} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" />{busy ? t('searchLoading') : t('addReferences')}</button>
    {status && <p className="tasks-empty" role="status">{status}</p>}
  </div>
}
