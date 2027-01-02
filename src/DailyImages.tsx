import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Download, Footprints, ImageIcon, ImagePlus, RefreshCw, Settings, Shuffle, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import { MakeReference } from './MakeReference'
import { ImageReferences } from './ImageReferences'
import { shrink } from './shrinkImage'
import type { DailyImage, ImageTheme, SyncBackend } from './sync/types'

const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-') }

const PROMPT_LIMIT = 4000

/** The way to a finished painting: 3 stages, each generate, pick the best, put the final together. */
const STEPS = 9
const stepName = (t: (key: string) => string, step: number) => `${t(`stage_${Math.floor(step / 3)}`)} · ${t(`phase_${step % 3}`).split(':')[0].replace(/\.$/, '')}`

function StepDots({ step }: { step: number }) {
  return <span className="step-dots" aria-hidden="true">{Array.from({ length: STEPS }, (_, index) =>
    <span key={index} className={index < step ? 'step-dot done' : index === step ? 'step-dot now' : 'step-dot'} />)}</span>
}

/** One small step a day on the painting closest to finished, or on another she picks. */
function TodayStep({ cloud, themes, day, doneSlot, onStep }: {
  cloud: SyncBackend; themes: ImageTheme[]; day: string; doneSlot: HTMLElement | null; onStep: (id: number, step: number, day: string | null) => void
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const open = themes.filter((theme) => (theme.step ?? 0) < STEPS)
  const doneToday = themes.filter((theme) => theme.stepDay === day)
  const closest = [...open].sort((a, b) => (b.step ?? 0) - (a.step ?? 0) || a.id - b.id)
  const theme = open.find((other) => other.id === picked) ?? closest.find((other) => !doneToday.some((done) => done.id === other.id)) ?? closest[0]
  const save = async (target: ImageTheme, step: number, when: string | null) => {
    setError('')
    const before = { step: target.step ?? 0, day: target.stepDay ?? null }
    onStep(target.id, step, when)
    try { await cloud.setThemeStep(target.id, step, when) } catch (failure) { onStep(target.id, before.step, before.day); setError(errorText(failure)) }
  }
  const done = doneToday.length > 0 && doneSlot && createPortal(doneToday.map((other) => {
    const step = (other.step ?? 1) - 1
    return <button key={other.id} type="button" className="today-step today-step-done" title={t('doneUndo')} onClick={() => void save(other, step, null)}>
      <Check aria-hidden="true" /><span><strong>{other.name}</strong><small>{step + 1 >= STEPS ? t('paintingReady') : stepName(t, step)}</small></span><StepDots step={step + 1} />
    </button>
  }), doneSlot)
  const head = <h3><Footprints aria-hidden="true" />{t('todayStep')}{theme && (!doneToday.length || more) ? `: ${theme.name}` : ''}</h3>
  if (doneToday.length && !more) return <>{done}<section className="today-step" aria-label={t('todayStep')}>{head}
    <p className="tasks-empty">{t('stepDoneToday')}</p>
    {open.length > 0 && <button type="button" className="add-theme" onClick={() => setMore(true)}>{t('oneMoreStep')}</button>}
  </section></>
  if (!theme) return <>{done}<section className="today-step" aria-label={t('todayStep')}>{head}<p className="tasks-empty">{t('allPaintingsReady')}</p></section></>
  const step = theme.step ?? 0
  const others = open.filter((other) => other.id !== theme.id)
  return <>{done}<section className="today-step" aria-label={t('todayStep')}>{head}
    <StepDots step={step} />
    <p><strong>{t('stepOf', { step: step + 1 })} · {t(`stage_${Math.floor(step / 3)}`)}</strong><br />{t(`phase_${step % 3}`)}</p>
    {error && <p className="tasks-empty" role="status">{error}</p>}
    <span className="daily-image-actions">
      <button type="button" className="button primary" onClick={() => { setPicked(null); setMore(false); void save(theme, step + 1, day) }}><Check aria-hidden="true" />{t('stepDone')}</button>
      {others.length > 0 && <button type="button" className="button secondary" onClick={() => setPicked(others[Math.floor(Math.random() * others.length)].id)}><Shuffle aria-hidden="true" />{t('otherPainting')}</button>}
    </span>
  </section></>
}

/** One theme's name, prompt and references. A new theme is saved first, then takes references. */
function ThemeSettings({ cloud, theme, character, onSaved, onDeleted, onClose }: {
  cloud: SyncBackend; theme: ImageTheme | null; character: boolean; onSaved: (theme: ImageTheme) => void; onDeleted: (id: number) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const [id, setId] = useState(theme?.id)
  const [name, setName] = useState(theme?.name ?? '')
  const [prompt, setPrompt] = useState(theme?.prompt ?? '')
  const [avoid, setAvoid] = useState(theme?.avoid ?? '')
  const [step, setStep] = useState(theme?.step ?? 0)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const saved = { name: name.trim() || t(character ? 'character' : 'imageOfDay'), prompt: prompt.trim(), avoid: avoid.trim(), character }
      const newId = await cloud.saveImageTheme({ id, ...saved })
      const stepDay = step === (theme?.step ?? 0) ? theme?.stepDay ?? null : null
      if (!character && step !== (theme?.step ?? 0)) await cloud.setThemeStep(newId, step, null)
      onSaved({ ...theme, id: newId, ...saved, step, stepDay })
      // A new theme stays open, so references can be added to it; a changed one is done.
      if (id !== undefined) return onClose()
      setId(newId)
      setStatus(t('themeSavedAddReferences'))
    } catch (error) {
      // The cloud keeps up to 50 themes and characters; a new one past that is refused by its row rule.
      setStatus(id === undefined && /row-level security/.test(errorText(error)) ? t('themesLimit', { count: 50 }) : errorText(error))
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
    <h2 id="theme-title">{t(character ? 'character' : 'imageSettings')}</h2>
    {character && <p className="tasks-empty">{t('characterHelp')}</p>}
    <input value={name} maxLength={100} aria-label={t(character ? 'characterName' : 'themeName')} placeholder={t(character ? 'characterName' : 'themeName')} onChange={(event) => { setName(event.target.value); setStatus('') }} />
    <textarea value={prompt} maxLength={PROMPT_LIMIT} rows={6} aria-label={t(character ? 'characterLore' : 'imageSettings')} placeholder={t(character ? 'characterLore' : 'imagePlaceholder')}
      onChange={(event) => { setPrompt(event.target.value); setStatus('') }} />
    <label className="field"><span>{t('themeAvoid')}</span>
      <textarea value={avoid} maxLength={PROMPT_LIMIT} rows={3} placeholder={t('themeAvoidPlaceholder')} onChange={(event) => { setAvoid(event.target.value); setStatus('') }} /></label>
    {!character && <label className="field"><span>{t('stepSetting')}</span>
      <select value={step} onChange={(event) => setStep(Number(event.target.value))}>
        <option value={0}>{t('stepNotStarted')}</option>
        {Array.from({ length: STEPS }, (_, index) => <option key={index} value={index + 1}>{index + 1}. {stepName(t, index)} ✓</option>)}
      </select></label>}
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
export function DailyImages({ cloud, day, adding, addingCharacter, doneSlot }: {
  cloud: SyncBackend | null; day: string; /** Grows when she asks for a new theme. */ adding: number; /** Grows when she asks for a new character. */ addingCharacter: number; /** Where the pictures with a note go: the Done column. */ doneSlot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const [themes, setThemes] = useState<ImageTheme[]>([])
  const [images, setImages] = useState<DailyImage[]>([])
  const [editing, setEditing] = useState<ImageTheme | 'new' | 'newCharacter' | null>(null)

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getImageThemes().then((list) => { if (live) setThemes(list) }).catch(() => { if (live) setThemes([]) })
    return () => { live = false }
  }, [cloud])
  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getDailyImages(day).then((list) => { if (live) setImages(list) }).catch(() => { if (live) setImages([]) })
    return () => { live = false; setImages([]) }
  }, [cloud, day])

  // While a theme is being made again, look for its new picture every 20 seconds.
  const waiting = themes.some((theme) => theme.rerun)
  useEffect(() => {
    if (!cloud || !waiting) return
    const timer = window.setInterval(() => {
      cloud.getImageThemes().then(setThemes).catch(() => {})
      cloud.getDailyImages(day).then(setImages).catch(() => {})
    }, 20000)
    return () => window.clearInterval(timer)
  }, [cloud, day, waiting])
  const [rerunError, setRerunError] = useState('')
  const rerun = async (theme: ImageTheme) => {
    const ask = !theme.rerun
    setRerunError('')
    setThemes((list) => list.map((other) => other.id === theme.id ? { ...other, rerun: ask ? 'asked' : null } : other))
    try { await cloud?.askThemeRerun(theme.id, ask) } catch (error) { setRerunError(errorText(error)) }
  }
  const isToday = day === today()

  const [seenAdding, setSeenAdding] = useState(adding)
  if (adding !== seenAdding) { setSeenAdding(adding); setEditing('new') }
  const [seenAddingCharacter, setSeenAddingCharacter] = useState(addingCharacter)
  if (addingCharacter !== seenAddingCharacter) { setSeenAddingCharacter(addingCharacter); setEditing('newCharacter') }

  if (!cloud) return null
  const saved = (theme: ImageTheme) => setThemes((list) => list.some((other) => other.id === theme.id)
    ? list.map((other) => other.id === theme.id ? { ...other, ...theme } : other) : [...list, theme])
  const stepped = (id: number, step: number, when: string | null) => setThemes((list) => list.map((other) => other.id === id ? { ...other, step, stepDay: when } : other))
  const characters = themes.filter((theme) => theme.character)
  const plain = themes.filter((theme) => !theme.character)
  const shown: (ImageTheme | null)[] = plain.length ? plain : [null]

  // A picture she wrote a note about or made a reference is dealt with: it moves to the Done column.
  const isDone = (image: DailyImage) => Boolean(image.src && (image.feedback || image.feedbackImage || image.kept))
  const section = (theme: ImageTheme | null, own: DailyImage[], done: boolean) =>
      <section key={`${theme?.id ?? 'none'}-${done}`} className="daily-images" aria-label={theme?.name || t('imageOfDay')}>
        <div className="daily-images-head">
          <h3><ImageIcon aria-hidden="true" />{theme?.name || t('imageOfDay')}{theme && <StepDots step={theme.step ?? 0} />}</h3>
          <span className="prompt-head-actions">
            {theme && isToday && <button type="button" className={theme.rerun ? 'icon-button prompt-rerun spinning' : 'icon-button prompt-rerun'} onClick={() => void rerun(theme)}
              aria-label={t(theme.rerun ? 'rerunCancel' : 'makeImageNow')} title={t(theme.rerun ? 'rerunCancel' : 'makeImageNow')}><RefreshCw aria-hidden="true" /></button>}
            <button type="button" className="icon-button" onClick={() => setEditing(theme ?? 'new')} aria-label={t('imageSettings')}><Settings aria-hidden="true" /></button>
          </span>
        </div>
        {theme?.rerun && <p className="tasks-empty" role="status">{t(theme.rerun === 'running' ? 'imageRerunRunning' : 'imageRerunAsked')}</p>}
        {rerunError && theme?.rerun !== undefined && <p className="tasks-empty" role="status">{rerunError}</p>}
        {own.length === 0 && <p className="tasks-empty">{t(done ? 'noImages' : 'allImagesNoted')}</p>}
        {own.map((image) => <figure key={image.source} className="daily-image">
          {image.src && <img src={image.src} alt={image.prompt} loading="lazy" />}
          <figcaption>
            <strong>{image.label || t(`imageSource_${image.source}`)}</strong>
            <details className="prompt-fold"><summary>{t('showPrompt')}</summary><span>{image.prompt}</span></details>
            {image.src && <span className="daily-image-actions">
              <MakeReference cloud={cloud} image={image.id} theme={image.theme ?? theme?.id} kept={image.kept}
                onKept={() => setImages((list) => list.map((other) => other.id === image.id ? { ...other, kept: true } : other))} />
              <a className="button secondary" href={image.src} download={`${theme?.name || 'image'}-${day}-${image.source}.${image.src.slice(11, image.src.indexOf(';')).replace('jpeg', 'jpg')}`}><Download aria-hidden="true" />{t('saveImage')}</a>
            </span>}
            {image.src && <PictureFeedback cloud={cloud} image={image} onSaved={(feedback, feedbackImage) => setImages((list) => list.map((other) => other.id === image.id ? { ...other, feedback, feedbackImage, feedbackDone: false } : other))} />}
          </figcaption>
        </figure>)}
      </section>

  return <>
    {isToday && plain.length > 0 && <TodayStep cloud={cloud} themes={plain} day={day} doneSlot={doneSlot} onStep={stepped} />}
    {characters.length > 0 && <div className="characters-row" aria-label={t('characters')}><span>{t('characters')}:</span>
      {characters.map((character) => <button key={character.id} type="button" className="add-theme" onClick={() => setEditing(character)}><Settings aria-hidden="true" />{character.name}</button>)}</div>}
    {shown.map((theme) => {
      const own = images.filter((image) => theme ? image.theme === theme.id : true)
      const todo = own.filter((image) => !isDone(image))
      return todo.length || !own.length ? section(theme, todo, own.length === 0) : section(theme, [], false)
    })}
    {doneSlot && createPortal(shown.map((theme) => {
      const done = images.filter((image) => (theme ? image.theme === theme.id : true) && isDone(image))
      return done.length ? section(theme, done, true) : null
    }), doneSlot)}
    {editing && <ThemeSettings cloud={cloud} theme={typeof editing === 'string' ? null : editing} character={editing === 'newCharacter' || (typeof editing !== 'string' && editing.character)} onSaved={saved}
      onDeleted={(id) => setThemes((list) => list.filter((other) => other.id !== id))} onClose={() => setEditing(null)} />}
  </>
}
