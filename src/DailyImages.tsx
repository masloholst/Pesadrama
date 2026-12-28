import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, ExternalLink, ImageIcon, ImagePlus, Settings, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import { MakeReference } from './MakeReference'
import { ImageReferences } from './ImageReferences'
import { shrink } from './shrinkImage'
import type { DailyImage, ImageTheme, SyncBackend } from './sync/types'

const DREAMINA = 'https://dreamina.capcut.com/ai-tool/home?type=image'
const PROMPT_LIMIT = 4000

/** One theme's name, prompt and references. A new theme is saved first, then takes references. */
function ThemeSettings({ cloud, theme, onSaved, onDeleted, onClose }: {
  cloud: SyncBackend; theme: ImageTheme | null; onSaved: (theme: ImageTheme) => void; onDeleted: (id: number) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const [id, setId] = useState(theme?.id)
  const [name, setName] = useState(theme?.name ?? '')
  const [prompt, setPrompt] = useState(theme?.prompt ?? '')
  const [avoid, setAvoid] = useState(theme?.avoid ?? '')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const saved = { name: name.trim() || t('imageOfDay'), prompt: prompt.trim(), avoid: avoid.trim() }
      const newId = await cloud.saveImageTheme({ id, ...saved })
      onSaved({ id: newId, ...saved })
      // A new theme stays open, so references can be added to it; a changed one is done.
      if (id !== undefined) return onClose()
      setId(newId)
      setStatus(t('themeSavedAddReferences'))
    } catch (error) {
      setStatus(errorText(error))
    } finally {
      setSaving(false)
    }
  }
  const remove = async () => {
    if (id === undefined || !await askConfirm(t('deleteThemeConfirm', { name: name || t('imageOfDay') }), t('delete'))) return
    try { await cloud.deleteImageTheme(id); onDeleted(id); onClose() } catch (error) { setStatus(errorText(error)) }
  }

  return <Backdrop onClose={onClose}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="theme-title"
    onSubmit={(event) => { event.preventDefault(); void save() }}>
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="theme-title">{t('imageSettings')}</h2>
    <input value={name} maxLength={100} aria-label={t('themeName')} placeholder={t('themeName')} onChange={(event) => { setName(event.target.value); setStatus('') }} />
    <textarea value={prompt} maxLength={PROMPT_LIMIT} rows={6} aria-label={t('imageSettings')} placeholder={t('imagePlaceholder')}
      onChange={(event) => { setPrompt(event.target.value); setStatus('') }} />
    <label className="field"><span>{t('themeAvoid')}</span>
      <textarea value={avoid} maxLength={PROMPT_LIMIT} rows={3} placeholder={t('themeAvoidPlaceholder')} onChange={(event) => { setAvoid(event.target.value); setStatus('') }} /></label>
    {status && <p className="tasks-empty" role="status">{status}</p>}
    {id !== undefined ? <ImageReferences cloud={cloud} theme={id} /> : <p className="tasks-empty">{t('saveForReferences')}</p>}
    <div className="edit-actions">
      {id !== undefined && <button type="button" className="button secondary" onClick={() => void remove()}>{t('delete')}</button>}
      <button className="button primary" disabled={saving}>{t('save')}</button>
    </div>
  </form></Backdrop>
}

/** Her note under a picture: what she likes, what not, what to change. The morning task reads it. */
function PictureFeedback({ cloud, image, onSaved }: { cloud: SyncBackend; image: DailyImage; onSaved: (feedback: string, picture: string) => void }) {
  const { t } = useTranslation()
  const [status, setStatus] = useState('')
  const text = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const save = async (value: string, picture = image.feedbackImage) => {
    const feedback = value.trim().slice(0, 2000)
    if (feedback === image.feedback && picture === image.feedbackImage) return
    try {
      await cloud.setImageFeedback(image.id, feedback, picture === image.feedbackImage ? undefined : picture)
      onSaved(feedback, picture)
      setStatus(feedback || picture ? t('feedbackSaved') : '')
    } catch (error) { setStatus(errorText(error)) }
  }
  // Pictures are kept one data: URL per line; a pasted or chosen one is saved at once, with the words written so far.
  const pictures = image.feedbackImage ? image.feedbackImage.split('\n') : []
  const addPictures = async (picked: (File | null)[]) => {
    const files = picked.filter((item): item is File => Boolean(item?.type.startsWith('image/')))
    if (!files.length) return
    try {
      const added = await Promise.all(files.map(async (item) => `data:image/jpeg;base64,${await shrink(item)}`))
      await save(text.current?.value ?? image.feedback, [...pictures, ...added].slice(-6).join('\n'))
    } catch (error) { setStatus(errorText(error)) }
  }
  return <span className="picture-feedback">
    <textarea ref={text} key={image.id} className="reference-role" rows={2} defaultValue={image.feedback} maxLength={2000} placeholder={t('feedbackPlaceholder')} aria-label={t('feedbackPlaceholder')}
      onBlur={(event) => void save(event.target.value)}
      onPaste={(event) => {
        const picked = [...event.clipboardData.items].filter((item) => item.kind === 'file' && item.type.startsWith('image/')).map((item) => item.getAsFile())
        if (picked.length) { event.preventDefault(); void addPictures(picked) }
      }} />
    {pictures.length > 0 && <span className="feedback-pictures">{pictures.map((picture, index) => <span key={index} className="feedback-picture">
      <img src={picture} alt={t('feedbackPicture')} />
      <button type="button" aria-label={`${t('delete')} ${t('feedbackPicture')}`} onClick={() => void save(text.current?.value ?? image.feedback, pictures.filter((_, other) => other !== index).join('\n'))}><X aria-hidden="true" /></button>
    </span>)}</span>}
    {pictures.length < 6 && <button type="button" className="add-theme later-button" onClick={() => file.current?.click()}><ImagePlus aria-hidden="true" />{t('feedbackAddPicture')}</button>}
    <input ref={file} type="file" accept="image/*" multiple hidden onChange={(event) => { void addPictures([...(event.target.files ?? [])]); event.target.value = '' }} />
    {status ? <small role="status">{status}</small> : (image.feedback || image.feedbackImage) && image.feedbackDone && <small>{t('feedbackDone')}</small>}
  </span>
}

/** The private pictures of the day, one card per theme, made each morning from its prompt; only she sees them, signed in. */
export function DailyImages({ cloud, day, adding, doneSlot }: {
  cloud: SyncBackend | null; day: string; /** Grows when she asks for a new theme. */ adding: number; /** Where the pictures with a note go: the Done column. */ doneSlot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const [themes, setThemes] = useState<ImageTheme[]>([])
  const [images, setImages] = useState<DailyImage[]>([])
  const [editing, setEditing] = useState<ImageTheme | 'new' | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getImageThemes().then((list) => { if (live) setThemes(list) }).catch(() => { if (live) setThemes([]) })
    return () => { live = false }
  }, [cloud])
  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getDailyImages(day).then((list) => { if (live) setImages(list.filter((image) => image.source !== 'dreamina')) }) // Dreamina prompts are not shown: she does not use them.catch(() => { if (live) setImages([]) })
    return () => { live = false; setImages([]) }
  }, [cloud, day])

  const [seenAdding, setSeenAdding] = useState(adding)
  if (adding !== seenAdding) { setSeenAdding(adding); setEditing('new') }

  if (!cloud) return null
  const copy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => { setCopied(key); window.setTimeout(() => setCopied(''), 2000) })
  }
  const saved = (theme: ImageTheme) => setThemes((list) => list.some((other) => other.id === theme.id)
    ? list.map((other) => other.id === theme.id ? theme : other) : [...list, theme])
  const shown: (ImageTheme | null)[] = themes.length ? themes : [null]

  // A picture she wrote a note about or made a reference is dealt with: it moves to the Done column.
  const isDone = (image: DailyImage) => Boolean(image.src && (image.feedback || image.feedbackImage || image.kept))
  const section = (theme: ImageTheme | null, own: DailyImage[], done: boolean) =>
      <section key={`${theme?.id ?? 'none'}-${done}`} className="daily-images" aria-label={theme?.name || t('imageOfDay')}>
        <div className="daily-images-head">
          <h3><ImageIcon aria-hidden="true" />{theme?.name || t('imageOfDay')}</h3>
          <button type="button" className="icon-button" onClick={() => setEditing(theme ?? 'new')} aria-label={t('imageSettings')}><Settings aria-hidden="true" /></button>
        </div>
        {own.length === 0 && <p className="tasks-empty">{t(done ? 'noImages' : 'allImagesNoted')}</p>}
        {own.map((image) => <figure key={image.source} className="daily-image">
          {image.src && <img src={image.src} alt={image.prompt} loading="lazy" />}
          <figcaption>
            <strong>{t(`imageSource_${image.source}`)}</strong>
            <details className="prompt-fold"><summary>{t('showPrompt')}</summary><span>{image.prompt}</span></details>
            {image.src && <span className="daily-image-actions">
              <MakeReference cloud={cloud} image={image.id} theme={image.theme ?? theme?.id} kept={image.kept}
                onKept={() => setImages((list) => list.map((other) => other.id === image.id ? { ...other, kept: true } : other))} />
              <a className="button secondary" href={image.src} download={`${theme?.name || 'image'}-${day}-${image.source}.${image.src.slice(11, image.src.indexOf(';')).replace('jpeg', 'jpg')}`}><Download aria-hidden="true" />{t('saveImage')}</a>
            </span>}
            {image.src && <PictureFeedback cloud={cloud} image={image} onSaved={(feedback, feedbackImage) => setImages((list) => list.map((other) => other.id === image.id ? { ...other, feedback, feedbackImage, feedbackDone: false } : other))} />}
            {image.source === 'dreamina' && <span className="daily-image-actions">
              <button type="button" className="button secondary" onClick={() => copy(`${image.theme}`, image.prompt)}><Copy aria-hidden="true" />{t(copied === `${image.theme}` ? 'copied' : 'copyPrompt')}</button>
              <a className="button secondary" href={DREAMINA} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Dreamina</a>
            </span>}
          </figcaption>
        </figure>)}
      </section>

  return <>
    {shown.map((theme) => {
      const own = images.filter((image) => theme ? image.theme === theme.id : true)
      const todo = own.filter((image) => !isDone(image))
      return todo.length || !own.length ? section(theme, todo, own.length === 0) : section(theme, [], false)
    })}
    {doneSlot && createPortal(shown.map((theme) => {
      const done = images.filter((image) => (theme ? image.theme === theme.id : true) && isDone(image))
      return done.length ? section(theme, done, true) : null
    }), doneSlot)}
    {editing && <ThemeSettings cloud={cloud} theme={editing === 'new' ? null : editing} onSaved={saved}
      onDeleted={(id) => setThemes((list) => list.filter((other) => other.id !== id))} onClose={() => setEditing(null)} />}
  </>
}
