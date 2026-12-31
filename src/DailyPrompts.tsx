import { Fragment, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bookmark, BookmarkCheck, Check, Eye, RefreshCw, Settings, Sparkles, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { askConfirm } from './dialogStore'
import { errorText } from './errorText'
import { PromptImages, type PendingImage } from './PromptImages'
import type { DailyPrompt, PromptResult, SyncBackend } from './sync/types'
import type { Application, LaterItem, SeenItem } from './types'

const PROMPT_LIMIT = 4000

/** Today on this device, as YYYY-MM-DD. */
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-') }

/** An answer as text, with its web links made clickable. */
export function Answer({ text }: { text: string }) {
  return <p className="prompt-result">{text.replace(/\*\*/g, '').split(/(https?:\/\/[^\s)]+)/g).map((part, index) => index % 2
    ? <a key={index} href={part} target="_blank" rel="noreferrer">{part}</a>
    : <Fragment key={index}>{part}</Fragment>)}</p>
}

/** The places of an answer that lists several, one per paragraph with a link; fewer than two means it suggests one place.
 * A list is numbered (1., 2.) or links to different sites; several links to one site without numbers are one place. */
/** Links to her own portfolio (in a draft letter, say) are not places to apply to. */
const OWN_SITE = /^https?:\/\/(www\.)?ovchinnikova\.art/i
const placeLink = (text: string) => (text.match(/https?:\/\/[^\s)]+/g) ?? []).find((url) => !OWN_SITE.test(url))

/** Marks a seen answer that was a thing to do (no link) and is done, not let pass. */
const DONE = 'done:'

function answerPlaces(text: string) {
  const places = linkedBlocks(text)
  const numbered = places.filter((place) => /^\s*\d+[.)]/.test(place.block)).length >= 2
  const sites = new Set(places.map((place) => { try { return new URL(place.url).hostname.replace(/^www\./, '') } catch { return place.url } }))
  return numbered || sites.size >= 2 ? places : places.slice(0, 1)
}
function linkedBlocks(text: string) {
  return text.split(/\n\s*\n/).map((block) => {
    const url = placeLink(block)
    if (!url) return null
    const first = (block.split('\n').find((line) => line.trim()) ?? '').replace(/https?:\/\/[^\s)]+/g, '').replace(/\*\*/g, '')
    const title = first.replace(/^\s*\d+[.)]\s*/, '').split(/\s+[—–]\s+/)[0].replace(/[\s:;,.-]+$/, '').trim().slice(0, 300)
    return { block, url, title: title || url }
  }).filter((item): item is { block: string; url: string; title: string } => item !== null)
}

/** The place an answer suggests: its first link, and a name from its first line. Without a link the answer itself stands for it. */
function applyPlace(text: string, fallback: string) {
  // An answer with no link is a thing to do, not a place to apply to.
  const url = placeLink(text)
  if (!url) return undefined
  const first = (text.split('\n').find((line) => line.trim()) ?? '').replace(/https?:\/\/[^\s)]+/g, '').replace(/[\s—–:-]+$/, '').trim()
  const title = (first.includes(': ') ? first.slice(first.indexOf(': ') + 2) : first).slice(0, 300)
  return { url, title: title || fallback }
}

/** The name and text of one daily prompt. */
function PromptSettings({ cloud, item, onSaved, onDeleted, onClose }: {
  cloud: SyncBackend; item: DailyPrompt | null; onSaved: (item: DailyPrompt) => void; onDeleted: (id: number) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(item?.name ?? '')
  const [prompt, setPrompt] = useState(item?.prompt ?? '')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<PendingImage[]>([])

  const save = async () => {
    setSaving(true)
    try {
      const saved = { name: name.trim() || t('dailyPrompt'), prompt: prompt.trim() }
      const id = await cloud.saveDailyPrompt({ id: item?.id, ...saved })
      for (const image of pending) await cloud.addPromptImage(id, image.name, 'image/jpeg', image.data)
      onSaved({ id, ...saved })
      onClose()
    } catch (error) {
      setStatus(errorText(error))
      setSaving(false)
    }
  }
  const remove = async () => {
    if (!item || !await askConfirm(t('deletePromptConfirm', { name: item.name }), t('delete'))) return
    try { await cloud.deleteDailyPrompt(item.id); onDeleted(item.id); onClose() } catch (error) { setStatus(errorText(error)) }
  }

  return <Backdrop onClose={onClose}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="prompt-title"
    onSubmit={(event) => { event.preventDefault(); void save() }}>
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="prompt-title">{t('dailyPrompt')}</h2>
    <input value={name} maxLength={100} aria-label={t('dailyPromptName')} placeholder={t('dailyPromptName')} onChange={(event) => setName(event.target.value)} />
    <textarea value={prompt} maxLength={PROMPT_LIMIT} rows={6} aria-label={t('dailyPrompt')} placeholder={t('dailyPromptPlaceholder')} onChange={(event) => setPrompt(event.target.value)} />
    <PromptImages cloud={cloud} prompt={item?.id ?? null} pending={pending} onPending={setPending} />
    {status && <p className="tasks-empty" role="status">{status}</p>}
    <div className="edit-actions">
      {item && <button type="button" className="button secondary" onClick={() => void remove()}>{t('delete')}</button>}
      <button className="button primary" disabled={saving || !prompt.trim()}>{t('save')}</button>
    </div>
  </form></Backdrop>
}

/** Her daily prompts and what the cloud found or did for them this day; only she sees them, signed in. */
export function DailyPrompts({ cloud, day, adding, later, onLater, onApply, applied, doneSlot, onPlaces, seen, onSeen }: {
  cloud: SyncBackend | null; day: string; /** Grows when she asks for a new prompt. */ adding: number; later: LaterItem[]; onLater: (item: LaterItem) => void
  onApply: (title: string, url: string) => void; /** The application to the place, if she applied. */ applied: (url: string) => Application | undefined
  /** Answers she only looked at: they go to Done too, but are not counted as done. */ seen: SeenItem[]; onSeen: (item: SeenItem) => void
  /** Tells which places today's answers suggest, so their applications are not shown twice. */ onPlaces: (urls: string[]) => void
  /** Where an answer goes once she applied to its place: the Done column. */ doneSlot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const [items, setItems] = useState<DailyPrompt[]>([])
  const [results, setResults] = useState<PromptResult[]>([])
  const [editing, setEditing] = useState<DailyPrompt | 'new' | null>(null)

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getDailyPrompts().then((list) => { if (live) setItems(list) }).catch(() => { if (live) setItems([]) })
    return () => { live = false }
  }, [cloud])
  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getPromptResults(day).then((list) => { if (live) setResults(list) }).catch(() => { if (live) setResults([]) })
    return () => { live = false; setResults([]) }
  }, [cloud, day])
  // Things to do (answers with no link) of the last two weeks stay today until she marks them done or seen.
  const [older, setOlder] = useState<(PromptResult & { day: string })[]>([])
  useEffect(() => {
    if (!cloud || day !== today()) return
    let live = true
    const from = new Date(`${day}T12:00:00`); from.setDate(from.getDate() - 14)
    cloud.getPromptResultsBetween(from.toLocaleDateString('en-CA'), day).then((list) => { if (live) setOlder(list) }).catch(() => {})
    return () => { live = false; setOlder([]) }
  }, [cloud, day])

  // While a prompt is being done again, look for its new answer every 20 seconds.
  const waiting = items.some((item) => item.rerun)
  useEffect(() => {
    if (!cloud || !waiting) return
    const timer = window.setInterval(() => {
      cloud.getDailyPrompts().then(setItems).catch(() => {})
      cloud.getPromptResults(day).then(setResults).catch(() => {})
    }, 20000)
    return () => window.clearInterval(timer)
  }, [cloud, day, waiting])
  const [rerunError, setRerunError] = useState('')
  const rerun = async (item: DailyPrompt) => {
    const ask = !item.rerun
    setRerunError('')
    setItems((list) => list.map((other) => other.id === item.id ? { ...other, rerun: ask ? 'asked' : null } : other))
    try { await cloud?.askPromptRerun(item.id, ask) } catch (error) { setRerunError(errorText(error)) }
  }
  const isToday = day === today()
  const removePrompt = async (item: DailyPrompt) => {
    if (!cloud || !await askConfirm(t('deletePromptConfirm', { name: item.name }), t('delete'))) return
    try { await cloud.deleteDailyPrompt(item.id); setItems((list) => list.filter((other) => other.id !== item.id)) } catch (error) { setRerunError(errorText(error)) }
  }

  // An answer with several places keeps its applications in the Done column, so only single-place answers are counted here.
  const places = results.filter((result) => answerPlaces(result.result).length < 2).flatMap((result) => result.result.match(/https?:\/\/[^\s)]+/g) ?? []).join('\n')
  useEffect(() => { onPlaces(places ? places.split('\n') : []) }, [places]) // eslint-disable-line react-hooks/exhaustive-deps

  const [seenAdding, setSeenAdding] = useState(adding)
  if (adding !== seenAdding) { setSeenAdding(adding); setEditing('new') }

  if (!cloud) return null
  const saved = (item: DailyPrompt) => setItems((list) => list.some((other) => other.id === item.id)
    ? list.map((other) => other.id === item.id ? item : other) : [...list, item])

  return <>
    {items.map((item) => {
      const result = results.find((other) => other.prompt === item.id)
      const several = result ? answerPlaces(result.result) : []
      const place = result && several.length < 2 ? applyPlace(result.result, `${item.id}-${day}`) : undefined
      // Any link of a one-place answer counts, so an application made from another of its links is found too.
      const application = place ? [place.url, ...(result?.result.match(/https?:\/\/[^\s)]+/g) ?? [])].map(applied).find(Boolean) : undefined
      const seenItem = seen.find((other) => other.id === `${item.id}-${day}`)
      const card = <section key={item.id} className="daily-images" aria-label={item.name}>
        <div className="daily-images-head">
          <h3><Sparkles aria-hidden="true" />{item.name}</h3>
          <span className="prompt-head-actions">
            {isToday && <button type="button" className={item.rerun ? 'icon-button prompt-rerun spinning' : 'icon-button prompt-rerun'} onClick={() => void rerun(item)}
              aria-label={t(item.rerun ? 'rerunCancel' : 'rerunPrompt')} title={t(item.rerun ? 'rerunCancel' : 'rerunPrompt')}><RefreshCw aria-hidden="true" /></button>}
            <button type="button" className="icon-button" onClick={() => setEditing(item)} aria-label={t('dailyPrompt')}><Settings aria-hidden="true" /></button>
            <button type="button" className="icon-button" onClick={() => void removePrompt(item)} aria-label={t('delete')} title={t('delete')}><Trash2 aria-hidden="true" /></button>
          </span>
        </div>
        {item.rerun && <p className="tasks-empty" role="status">{t(item.rerun === 'running' ? 'rerunRunning' : 'rerunAsked')}</p>}
        {rerunError && <p className="tasks-empty" role="status">{rerunError}</p>}
        {result && application && place ? <>
          {/* Done: one block, the application on top and the answer folded away. */}
          <button type="button" className="day-application" onClick={() => onApply(place.title, place.url)}>
            <strong><Check aria-hidden="true" />{t('appliedShort')}{application.works?.length ? ` · ${application.works.join(', ')}` : ''}</strong>
            <small>{application.title}</small>
          </button>
          <details className="prompt-fold"><summary>{t('showAnswer')}</summary><Answer text={result.result} /></details>
        </> : result && seenItem ? <>
          <button type="button" className="day-application day-seen" onClick={() => onSeen(seenItem)} title={t(seenItem.url === DONE ? 'doneUndo' : 'seenUndo')}>
            <strong>{seenItem.url === DONE ? <Check aria-hidden="true" /> : <Eye aria-hidden="true" />}{t(seenItem.url === DONE ? 'done' : 'seen')}</strong>
          </button>
          <details className="prompt-fold"><summary>{t('showAnswer')}</summary><Answer text={result.result} /></details>
        </> : result ? <>
          {several.length > 1 ? <>
            {result.result.split(/\n\s*\n/).map((block, index) => {
              const one = several.find((other) => other.block === block)
              const done = one ? applied(one.url) : undefined
              const passed = one ? seen.find((other) => other.id === `${item.id}-${day}-${one.url}`) : undefined
              if (one && passed) return <div key={index} className="answer-place">
                <button type="button" className="day-application day-seen" onClick={() => onSeen(passed)} title={t('seenUndo')}>
                  <strong><Eye aria-hidden="true" />{t('seen')}</strong><small>{one.title}</small></button>
              </div>
              return <div key={index} className="answer-place">
                <Answer text={block} />
                {one && <button type="button" className={done ? 'add-theme later-button answer-applied' : 'add-theme later-button'} onClick={() => onApply(one.title, one.url)}>
                  <Check aria-hidden="true" />{done ? `${t('appliedShort')}${done.works?.length ? ` · ${done.works.join(', ')}` : ''}` : t('applyCall')}</button>}
                {one && !done && (later.some((other) => other.id === `${item.id}-${day}-${one.url}`)
                  ? <p className="later-saved"><BookmarkCheck aria-hidden="true" />{t('savedForLater')}</p>
                  : <button type="button" className="add-theme later-button" onClick={() => onLater({ id: `${item.id}-${day}-${one.url}`, day, title: one.title, text: block.replace(/\*\*/g, '') })}><Bookmark aria-hidden="true" />{t('saveForLater')}</button>)}
                {one && !done && <button type="button" className="add-theme later-button" onClick={() => onSeen({ id: `${item.id}-${day}-${one.url}`, day, title: one.title, url: one.url })}><Eye aria-hidden="true" />{t('seen')}</button>}
              </div>
            })}
          </> : <Answer text={result.result} />}
          {later.some((other) => other.id === `${item.id}-${day}`)
            ? <p className="later-saved"><BookmarkCheck aria-hidden="true" />{t('savedForLater')}</p>
            : <button type="button" className="add-theme later-button" onClick={() => onLater({ id: `${item.id}-${day}`, day, title: item.name, text: result.result })}><Bookmark aria-hidden="true" />{t('saveForLater')}</button>}
          {place && <button type="button" className="add-theme later-button" onClick={() => onApply(place.title, place.url)}><Check aria-hidden="true" />{t('applyCall')}</button>}
          {!place && several.length < 2 && <button type="button" className="add-theme later-button" onClick={() => onSeen({ id: `${item.id}-${day}`, day, title: item.name, url: DONE })}><Check aria-hidden="true" />{t('done')}</button>}
          <button type="button" className="add-theme later-button" onClick={() => onSeen({ id: `${item.id}-${day}`, day, title: place?.title || item.name, url: place?.url ?? '' })}><Eye aria-hidden="true" />{t('seen')}</button>
        </> : <p className="tasks-empty">{t('noPromptResult')}</p>}
      </section>
      // Once she applied to the place of the answer, it is done.
      const pending = older.filter((other) => other.prompt === item.id && !placeLink(other.result) && !seen.some((mark) => mark.id === `${item.id}-${other.day}`))
      return <Fragment key={item.id}>
        {(application || seenItem) && doneSlot ? createPortal(card, doneSlot, item.id) : card}
        {pending.map((other) => <section key={other.day} className="daily-images" aria-label={`${item.name} ${other.day}`}>
          <div className="daily-images-head"><h3><Sparkles aria-hidden="true" />{item.name} · {new Date(`${other.day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</h3></div>
          <Answer text={other.result} />
          <button type="button" className="add-theme later-button" onClick={() => onSeen({ id: `${item.id}-${other.day}`, day: other.day, title: item.name, url: DONE })}><Check aria-hidden="true" />{t('done')}</button>
          <button type="button" className="add-theme later-button" onClick={() => onSeen({ id: `${item.id}-${other.day}`, day: other.day, title: item.name, url: '' })}><Eye aria-hidden="true" />{t('seen')}</button>
        </section>)}
      </Fragment>
    })}
    {editing && <PromptSettings cloud={cloud} item={editing === 'new' ? null : editing} onSaved={saved}
      onDeleted={(id) => setItems((list) => list.filter((other) => other.id !== id))} onClose={() => setEditing(null)} />}
  </>
}
