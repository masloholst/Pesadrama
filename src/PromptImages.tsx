import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import { shrink } from './shrinkImage'
import type { PromptImage, SyncBackend } from './sync/types'

export const MAX_PROMPT_IMAGES = 6

/** A screenshot not saved yet: the prompt is new and gets its id on Save. */
export interface PendingImage { key: number; name: string; data: string }

/** Screenshots for a daily prompt: the morning task looks at them. A new prompt keeps them in `pending` until it is saved. */
export function PromptImages({ cloud, prompt, pending, onPending }: {
  cloud: SyncBackend; prompt: number | null; pending: PendingImage[]; onPending: (list: PendingImage[]) => void
}) {
  const { t } = useTranslation()
  const [saved, setSaved] = useState<PromptImage[] | null>(prompt === null ? [] : null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [zoomed, setZoomed] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = () => prompt === null ? Promise.resolve() : cloud.getPromptImages(prompt).then(setSaved).catch((error: Error) => { setSaved([]); setStatus(errorText(error)) })
  useEffect(() => { void load() }, [cloud, prompt]) // eslint-disable-line react-hooks/exhaustive-deps

  const count = (saved?.length ?? 0) + pending.length
  const add = async (list: FileList | File[] | null) => {
    const files = [...(list ?? [])].filter((file) => file.type.startsWith('image/'))
    if (!files.length) return
    setBusy(true)
    setStatus('')
    try {
      const room = Math.max(0, MAX_PROMPT_IMAGES - count)
      const added: PendingImage[] = []
      for (const file of files.slice(0, room)) {
        const data = await shrink(file)
        const name = (file.name || 'screenshot').slice(0, 200)
        if (prompt === null) added.push({ key: Date.now() + added.length, name, data })
        else await cloud.addPromptImage(prompt, name, 'image/jpeg', data)
      }
      if (added.length) onPending([...pending, ...added])
      if (files.length > room) setStatus(t('promptImagesLimit', { count: MAX_PROMPT_IMAGES }))
      await load()
    } catch (error) {
      setStatus(errorText(error))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  // Screenshots pasted with Ctrl+V while the prompt is open are added.
  const pasted = useRef(add)
  useEffect(() => { pasted.current = add })
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.items ?? [])].filter((item) => item.type.startsWith('image/')).map((item) => item.getAsFile()).filter((file): file is File => Boolean(file))
      if (!files.length) return
      event.preventDefault()
      void pasted.current(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const remove = async (image: PromptImage) => {
    if (!await askConfirm(t('deletePromptImageConfirm'), t('delete'))) return
    try { await cloud.deletePromptImage(image.id); await load() } catch (error) { setStatus(errorText(error)) }
  }

  const shown = [
    ...(saved ?? []).map((image) => ({ key: `s${image.id}`, name: image.name, src: image.src, remove: () => void remove(image) })),
    ...pending.map((image) => ({ key: `p${image.key}`, name: image.name, src: `data:image/jpeg;base64,${image.data}`, remove: () => onPending(pending.filter((other) => other.key !== image.key)) })),
  ]
  const open = shown.find((image) => image.key === zoomed)

  return <div className="image-references">
    {shown.length > 0 && <div className="reference-grid">{shown.map((image) => <figure key={image.key}>
      <button type="button" className="reference-open" aria-label={t('zoomReference')} onClick={() => setZoomed(image.key)}><img src={image.src} alt={image.name} /></button>
      <button type="button" className="reference-delete" aria-label={`${t('delete')} ${image.name}`} onClick={image.remove}><X aria-hidden="true" /></button>
    </figure>)}</div>}
    {open && <div className="reference-zoom" role="dialog" aria-modal="true" aria-label={open.name} onClick={(event) => { if (event.target === event.currentTarget) setZoomed(null) }}>
      <button type="button" className="reference-zoom-close" aria-label={t('close')} onClick={() => setZoomed(null)}><X aria-hidden="true" /></button>
      <img src={open.src} alt={open.name} />
    </div>}
    <input ref={input} type="file" accept="image/*" multiple hidden onChange={(event) => void add(event.target.files)} />
    <button type="button" className="button secondary" disabled={busy || saved === null || count >= MAX_PROMPT_IMAGES} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" />{busy ? t('searchLoading') : t('addPromptImages')}</button>
    {status && <p className="tasks-empty" role="status">{status}</p>}
  </div>
}
