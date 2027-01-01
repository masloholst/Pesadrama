import { useEffect, useRef, useState } from 'react'
import { Bookmark, CalendarDays, Clock, Check, Images, ClipboardList, ExternalLink, Plus, RefreshCw, Repeat, Settings, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { Calendar } from './Calendar'
import { askConfirm } from './dialogStore'
import { dropOrder, flowOn, isFlowDone } from './flow'
import { openCallId, openCallOn, useOpenCalls } from './openCalls'
import { DailyImages } from './DailyImages'
import { DailyPrompts } from './DailyPrompts'
import { LaterDialog } from './LaterDialog'
import { GalleryDialog } from './GalleryDialog'
import { AppliedDate, ApplicationsDialog, WorksField } from './ApplicationsDialog'
import type { SyncBackend } from './sync/types'
import { dayKey, dayLabel } from './period'
import { TaskForm } from './TasksDialog'
import { useSavedView } from './viewMemory'
import type { Application, DiaryEntry, LaterItem, SeenItem, FlowDaily, FlowThing, TaskSchedule } from './types'

const NAME_LIMIT = 100
const HOLD_MS = 300
const MOVE_TOLERANCE = 8

interface Props {
  entries: DiaryEntry[]
  daily: FlowDaily[]
  today: Date
  language: string
  onChange: (day: string, change: Pick<DiaryEntry, 'flow' | 'flowOrder'>) => Promise<void>
  onDaily: (daily: FlowDaily[]) => Promise<void>
  /** The open calls she applied to. */
  applications: Application[]
  onApplications: (applications: Application[], savedWorks?: string[]) => Promise<void>
  savedWorks: string[]
  /** Daily answers put aside for later. */
  later: LaterItem[]
  onLater: (later: LaterItem[]) => Promise<void>
  seen: SeenItem[]
  onSeen: (seen: SeenItem[]) => Promise<void>
  /** The cloud, when signed in: it keeps the instructions for the open-call search. */
  cloud: SyncBackend | null
}

interface Drag { id: string; pointerId: number; touch: boolean; startX: number; startY: number; dx: number; dy: number; active: boolean; timer?: number }

/**
 * Small things for each day, added with the + of the day, in two columns: not done and done.
 * A tap moves a thing to the other column; holding it (or dragging with a mouse) moves it anywhere.
 */
export function FlowPage({ entries, daily, today, language, onChange, onDaily, applications, onApplications, savedWorks, later, onLater, seen, onSeen, cloud }: Props) {
  const { t } = useTranslation()
  // Today is chosen whenever the page opens.
  const [chosen, setChosen] = useState(() => dayKey(today))
  const [adding, setAdding] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [everyDay, setEveryDay] = useSavedView('flow-every-day', false)
  const [editing, setEditing] = useState<FlowThing | null>(null)
  const [applicationsOpen, setApplicationsOpen] = useState(false)
  // The link of the call just ticked as applied, to ask which works went with it.
  const [askWorks, setAskWorks] = useState<string | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [laterOpen, setLaterOpen] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  // Each press of an add button at the top asks the images or prompts below to open a new one.
  const [newTheme, setNewTheme] = useState(0)
  const [newCharacter, setNewCharacter] = useState(0)
  const [newPrompt, setNewPrompt] = useState(0)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const columnsRef = useRef<HTMLDivElement>(null)
  const ignoreClickUntil = useRef(0)
  const marked = new Set([...entries.filter((entry) => entry.flow?.length).map((entry) => entry.id), ...applications.map((item) => item.day)])

  const day = chosen
  const entry = entries.find((item) => item.id === day)
  const stored = entry?.flow ?? []
  // The link of the call she asked to replace, and when; the search answers within some minutes.
  const [replacing, setReplacing] = useSavedView<{ day: string; url: string; at: number; manual?: boolean } | null>('open-call-replacing', null)
  const waiting = replacing !== null && replacing.day === day
  useEffect(() => {
    if (!replacing) return
    // Gives up waiting after 30 minutes: the search found nothing, or did not run.
    const timer = window.setTimeout(() => setReplacing(null), Math.max(0, replacing.at + 30 * 60_000 - Date.now()))
    return () => window.clearTimeout(timer)
  }, [replacing, setReplacing])
  const openCall = openCallOn(useOpenCalls(waiting), day)
  const [replaceError, setReplaceError] = useState('')
  useEffect(() => { if (replacing && openCall && openCall.url !== replacing.url) setReplacing(null) }, [openCall, replacing, setReplacing])
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const [postponing, setPostponing] = useState(false)
  const [doneSlot, setDoneSlot] = useState<HTMLDivElement | null>(null)
  const [answerPlaces, setAnswerPlaces] = useState<string[]>([])
  const [postponeReason, setPostponeReason] = useState('')
  const [sending, setSending] = useState(false)
  const replace = async () => {
    if (!cloud || !openCall) return
    setReplaceError('')
    setSending(true)
    try {
      const started = await cloud.replaceOpenCall(day, reason.trim())
      setReplacing({ day, url: openCall.url, at: Date.now(), manual: !started })
      setAsking(false)
      setReason('')
    } catch (error) {
      setReplaceError(error instanceof Error ? error.message : String(error))
    } finally {
      setSending(false)
    }
  }
  // The open call of the day is a thing to apply to, kept by the day only once done.
  const things = flowOn(day, entry, openCall ? [...daily, { id: openCallId(day), name: `${t('applyTo')} ${openCall.title}`, since: day, schedule: { kind: 'once', date: day } }] : daily)
  const repeating = (id: string) => daily.find((item) => item.id === id)
  // Until the list arrives, a done open call is shown as an ordinary thing of the day.
  const fixed = (id: string) => Boolean(openCall) && id === openCallId(day)
  const order = () => things.map((thing) => thing.id)
  const openCallDone = stored.some((thing) => thing.id === openCallId(day) && isFlowDone(thing))
  const appliedHere = (url: string) => applications.find((item) => item.url === url)
  // The cloud keeps a copy of where she applied and with what, so the morning searches do not repeat them.
  // What she ignored goes along with status "seen", so the searches do not offer it again.
  const history = JSON.stringify([...applications.map((item) => ({ id: item.id, day: item.day, title: item.title, url: item.url ?? '', works: (item.works ?? []).join(', '), status: item.status })),
    ...seen.map((item) => ({ id: `seen-${item.id}`, day: item.day, title: item.title, url: item.url, works: '', status: 'seen' }))])
  const sentHistory = useRef('')
  useEffect(() => {
    if (!cloud || history === sentHistory.current) return
    sentHistory.current = history
    cloud.replaceApplications(JSON.parse(history)).catch(() => { sentHistory.current = '' })
  }, [cloud, history])
  /** "I applied" under a daily answer: the place goes to the applications, then she picks the works she sent. */
  const applyFromPrompt = async (title: string, url: string) => {
    if (!appliedHere(url)) await onApplications([...applications, { id: crypto.randomUUID(), day, title, url, status: 'applied' }])
    setAskWorks(url)
  }
  // Ticking the open call of the day means she applied: it goes to the applications, also when ticked before they existed.
  const applying = useRef(new Set<string>())
  useEffect(() => {
    if (!openCall || !openCallDone || appliedHere(openCall.url) || applying.current.has(openCall.url)) return
    applying.current.add(openCall.url)
    void onApplications([...applications, { id: crypto.randomUUID(), day, title: openCall.title, url: openCall.url,
      ...(openCall.organizer ? { organizer: openCall.organizer } : {}), ...(openCall.deadline ? { deadline: openCall.deadline } : {}), status: 'applied' }])
  })
  // An answer with no link (a speech, an exercise) once could be ticked "I applied"; it is not an application, so it goes.
  const notPlaces = applications.filter((item) => item.url?.startsWith('answer:'))
  useEffect(() => {
    if (notPlaces.length) void onApplications(applications.filter((item) => !item.url?.startsWith('answer:')))
  }, [notPlaces.length]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Unticking it the same day takes back an application nothing has happened to yet. */
  const unapply = (thing: FlowThing, done: boolean) => {
    if (done || !fixed(thing.id) || !openCall) return
    const item = appliedHere(openCall.url)
    applying.current.delete(openCall.url)
    if (item && item.status === 'applied' && item.day === day) void onApplications(applications.filter((other) => other.id !== item.id))
  }
  /** The button by the open call: marks it applied and asks for the works; once applied, it opens the works again. */
  const postponeId = openCall ? `postponed-${openCall.url}` : ''
  const postponed = later.some((item) => item.id === postponeId)
  /** A postponed call is kept for later, not rejected: another one is looked for today right away, once per call. */
  const findAfterPostpone = (url: string, reason: string) => {
    const asked = `pesadrama-postpone-search-${day}-${url}`
    if (!cloud || localStorage.getItem(asked)) return
    localStorage.setItem(asked, '1')
    void cloud.replaceOpenCall(day, `Postponed, not rejected: she keeps this call for later${reason ? ` (${reason})` : ''}. Find another one for today; do not add a rule against calls like this one.`)
      .then((started) => setReplacing({ day, url, at: Date.now(), manual: !started }))
      .catch((error: unknown) => { localStorage.removeItem(asked); setReplaceError(error instanceof Error ? error.message : String(error)) })
  }
  // Postponed before this search existed, or on another device: start it now.
  useEffect(() => {
    if (openCall && postponed && !waiting && !openCallDone && day === dayKey(today)) findAfterPostpone(openCall.url, '')
  })
  const postpone = () => {
    if (!openCall) return
    const details = [openCall.organizer, openCall.location, openCall.deadline && `${t('deadline')}: ${openCall.deadline}`, openCall.fee, openCall.note].filter(Boolean).join('\n')
    const text = [postponeReason.trim() && `${t('postponeWhy')}: ${postponeReason.trim()}`, details, openCall.url].filter(Boolean).join('\n\n')
    void onLater([...later.filter((other) => other.id !== postponeId), { id: postponeId, day, title: openCall.title, text }])
    setPostponing(false)
    findAfterPostpone(openCall.url, postponeReason.trim())
  }
  const applyNow = () => {
    const thing = things.find((item) => item.id === openCallId(day))
    if (!openCall) return
    if (thing && !isFlowDone(thing)) toggle(thing)
    else setAskWorks(openCall.url)
  }
  // The application of the open call shows in its done thing; others of the day get a line.
  /** Takes the application of the open call back: it was ticked by mistake. */
  const notApplied = async () => {
    const thing = things.find((item) => item.id === openCallId(day))
    const item = openCall && appliedHere(openCall.url)
    setAskWorks(null)
    if (openCall) applying.current.delete(openCall.url)
    if (item) await onApplications(applications.filter((other) => other.id !== item.id))
    if (thing) await onChange(day, { flow: withDone(thing, false) })
  }
  const dayApplications = applications.filter((item) => item.day === day && !(openCall && item.url === openCall.url && openCallDone))
  // Where she applied this day: done, so they sit in the Done column.
  const appliedLines = dayApplications.filter((item) => !item.url || !answerPlaces.includes(item.url)).map((item) => <button type="button" key={item.id} className="day-application"
    onClick={() => { if (item.url && appliedHere(item.url)) setAskWorks(item.url); else setApplicationsOpen(true) }}>
    <strong><Check aria-hidden="true" />{t('appliedShort')}{item.works?.length ? ` · ${item.works.join(', ')}` : ''}</strong>
    <small>{item.title}</small>
  </button>)
  const openCallApplication = openCall && openCallDone ? appliedHere(openCall.url) : undefined

  const add = async () => {
    const trimmed = name.trim()
    if (trimmed && everyDay) await onDaily([...daily, { id: crypto.randomUUID(), name: trimmed, since: day }])
    else if (trimmed) await onChange(day, { flow: [...stored, { id: crypto.randomUUID(), name: trimmed, done: false }] })
    setName('')
    setAdding(null)
  }
  /** The stored things of the day with `thing` done or not; a repeating one is kept only while done. */
  const withDone = (thing: FlowThing, done: boolean) => {
    const others = stored.filter((other) => other.id !== thing.id)
    if (repeating(thing.id) || fixed(thing.id)) return done ? [...others, { id: thing.id, name: thing.name, done: true }] : others
    return stored.map((other) => other.id === thing.id ? { ...other, done } : other)
  }
  const toggle = (thing: FlowThing) => {
    if (fixed(thing.id) && isFlowDone(thing) && openCall) return setAskWorks(openCall.url)
    unapply(thing, !isFlowDone(thing)); if (fixed(thing.id) && openCall && !isFlowDone(thing)) setAskWorks(openCall.url); void onChange(day, { flow: withDone(thing, !isFlowDone(thing)) }) }
  const remove = async (thing: FlowThing) => {
    if (!repeating(thing.id)) return onChange(day, { flow: stored.filter((other) => other.id !== thing.id) })
    if (await askConfirm(t('deleteDailyConfirm', { name: thing.name }), t('delete'))) await onDaily(daily.filter((item) => item.id !== thing.id))
  }

  /** Saved from the settings of a thing: "on a date" for this very day keeps it a thing of this day only. */
  const saveSettings = async (thing: FlowThing, newName: string, schedule: TaskSchedule) => {
    const item = repeating(thing.id)
    const onlyHere = schedule.kind === 'once' && schedule.date === day
    if (onlyHere && !item) await onChange(day, { flow: stored.map((other) => other.id === thing.id ? { ...other, name: newName } : other) })
    else {
      const next: FlowDaily = { id: thing.id, name: newName, since: item?.since ?? day, ...(schedule.kind === 'daily' ? {} : { schedule }) }
      await onDaily(item ? daily.map((other) => other.id === thing.id ? next : other) : [...daily, next])
      // A thing of this day becomes a repeating one; it stays here only if it was done.
      if (!item) await onChange(day, { flow: stored.filter((other) => other.id !== thing.id || isFlowDone(other)) })
    }
    setEditing(null)
  }

  useEffect(() => {
    const columns = columnsRef.current
    // Non-passive, so that the page does not scroll while a thing is carried.
    const block = (event: TouchEvent) => { if (dragRef.current?.active) event.preventDefault() }
    columns?.addEventListener('touchmove', block, { passive: false })
    return () => columns?.removeEventListener('touchmove', block)
  })

  const startDrag = (event: React.PointerEvent, thing: FlowThing) => {
    if (event.button !== 0 || dragRef.current) return
    const touch = event.pointerType !== 'mouse'
    const current: Drag = { id: thing.id, pointerId: event.pointerId, touch, startX: event.clientX, startY: event.clientY, dx: 0, dy: 0, active: false }
    const activate = () => { current.active = true; if (touch) navigator.vibrate?.(12); setDrag({ ...current }) }
    if (touch) current.timer = window.setTimeout(activate, HOLD_MS)
    dragRef.current = current
    const stop = () => {
      window.clearTimeout(current.timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      dragRef.current = null
      setDrag(null)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== current.pointerId) return
      current.dx = moved.clientX - current.startX
      current.dy = moved.clientY - current.startY
      if (!current.active) {
        if (Math.hypot(current.dx, current.dy) <= MOVE_TOLERANCE) return
        // A finger that moves before the hold is scrolling the page.
        if (touch) return stop()
        current.active = true
      }
      setDrag({ ...current })
    }
    const up = (lifted: PointerEvent) => {
      if (lifted.pointerId !== current.pointerId) return
      if (current.active) {
        ignoreClickUntil.current = Date.now() + 400
        drop(thing, lifted.clientX, lifted.clientY)
      }
      stop()
    }
    const cancel = (cancelled: PointerEvent) => { if (cancelled.pointerId === current.pointerId) stop() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  const drop = (thing: FlowThing, x: number, y: number) => {
    const columns = [...columnsRef.current?.querySelectorAll<HTMLElement>('.flow-column') ?? []]
    const column = columns.findIndex((element) => { const box = element.getBoundingClientRect(); return x >= box.left && x <= box.right })
    const done = column < 0 ? isFlowDone(thing) : column === 1
    const others = things.filter((other) => other.id !== thing.id && isFlowDone(other) === done)
    const before = others.find((other) => {
      const box = columnsRef.current?.querySelector(`[data-thing="${CSS.escape(other.id)}"]`)?.getBoundingClientRect()
      return box && y < box.top + box.height / 2
    })
    // The applied open call stays done; it is taken back only with Not applied.
    if (fixed(thing.id) && isFlowDone(thing) && !done) return
    if (done !== isFlowDone(thing)) unapply(thing, done)
    const flowOrder = dropOrder(order(), thing.id, before?.id ?? null, others.at(-1)?.id ?? null)
    void onChange(day, { flowOrder, ...(done !== isFlowDone(thing) ? { flow: withDone(thing, done) } : {}) })
  }

  const chip = (thing: FlowThing) => {
    const carried = drag?.active && drag.id === thing.id
    return <div key={thing.id} data-thing={thing.id} className={`flow-chip ${isFlowDone(thing) ? 'done' : ''} ${carried ? 'carried' : ''}`}
      style={carried ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}>
      {fixed(thing.id) && openCallApplication && <button type="button" className="flow-settings" aria-label={t('whichWorks')} onClick={() => setAskWorks(openCallApplication.url!)}><Settings aria-hidden="true" /></button>}
      {!fixed(thing.id) && <button type="button" className="flow-settings" aria-label={`${t('settings')} ${thing.name}`} onClick={() => setEditing(thing)}><Settings aria-hidden="true" /></button>}
      <button type="button" className="flow-name" onPointerDown={(event) => startDrag(event, thing)} onContextMenu={(event) => event.preventDefault()}
        onClick={() => { if (Date.now() >= ignoreClickUntil.current) toggle(thing) }}>
        {isFlowDone(thing) && <Check aria-hidden="true" />}<span>{fixed(thing.id) && openCallApplication ? `${t('appliedShort')}: ${openCallApplication.title}${openCallApplication.works?.length ? ` · ${openCallApplication.works.join(', ')}` : ''}` : thing.name}</span>{repeating(thing.id) && <Repeat className="flow-daily" aria-label={t('repeats')} />}</button>
      {fixed(thing.id) && openCall ? <a className="flow-remove" href={openCall.url} target="_blank" rel="noreferrer" aria-label={t('openLink')}><ExternalLink aria-hidden="true" /></a>
        : <button type="button" className="flow-remove" aria-label={`${t('delete')} ${thing.name}`} onClick={() => void remove(thing)}><X aria-hidden="true" /></button>}
    </div>
  }
  const editedItem = editing && repeating(editing.id)

  return <section className="page-section flow-page">
    <div className="flow-top">
      <button type="button" className="safety-button flow-calendar-toggle" aria-label={t('flow')} aria-expanded={calendarOpen} onClick={() => setCalendarOpen(!calendarOpen)}><CalendarDays aria-hidden="true" /></button>
      <button type="button" className="safety-button search-settings" onClick={() => setApplicationsOpen(true)}><ClipboardList aria-hidden="true" />{t('applications')}{applications.length ? ` · ${applications.length}` : ''}</button>
      <button type="button" className="safety-button search-settings" onClick={() => setLaterOpen(true)}><Bookmark aria-hidden="true" />{t('later')}{later.length ? ` · ${later.length}` : ''}</button>
      {cloud && <button type="button" className="safety-button flow-calendar-toggle" aria-label={t('gallery')} title={t('gallery')} onClick={() => setGalleryOpen(true)}><Images aria-hidden="true" /></button>}
    </div>
    {calendarOpen && <Calendar title={t('flow')} selected={chosen} dates={{ from: chosen, to: chosen }} marked={marked} language={language}
      onPick={(picked) => { setChosen(picked); setAdding(null); setCalendarOpen(false) }} />}
    <div className="flow-day">
      <header>
        <h2>{day === dayKey(today) ? `${t('today')} · ` : ''}{dayLabel(day, language, today)}</h2>
        {cloud && <span className="flow-add-cloud">
          <button type="button" className="add-theme" onClick={() => setNewTheme((count) => count + 1)}><Plus aria-hidden="true" />{t('imageTheme')}</button>
          <button type="button" className="add-theme" onClick={() => setNewCharacter((count) => count + 1)}><Plus aria-hidden="true" />{t('character')}</button>
          <button type="button" className="add-theme" onClick={() => setNewPrompt((count) => count + 1)}><Plus aria-hidden="true" />{t('dailyPrompt')}</button>
        </span>}
        <button type="button" className="flow-plus" aria-label={t('addFlow')} aria-expanded={adding === day} onClick={() => { setName(''); setAdding(adding === day ? null : day) }}><Plus aria-hidden="true" /></button>
      </header>
      {adding === day && <form className="flow-add" onSubmit={(event) => { event.preventDefault(); void add() }}>
        <input autoFocus value={name} maxLength={NAME_LIMIT} placeholder={t('flowPlaceholder')} aria-label={t('flowPlaceholder')} onChange={(event) => setName(event.target.value)} />
        <button className="button primary" disabled={!name.trim()}>{t('add')}</button>
        <label className="flow-switch"><input type="checkbox" role="switch" checked={everyDay} onChange={(event) => setEveryDay(event.target.checked)} /><span aria-hidden="true" />{t('everyDay')}</label>
      </form>}
      {openCall && !openCallDone && !postponed && <a className="open-call" href={openCall.url} target="_blank" rel="noreferrer">
        <small>{t('openCall')}</small>
        <strong>{openCall.title}<ExternalLink aria-hidden="true" /></strong>
        {[openCall.organizer, openCall.location, openCall.deadline && `${t('deadline')}: ${openCall.deadline}`, openCall.fee].filter(Boolean).map((line) => <span key={line}>{line}</span>)}
        {openCall.note && <p>{openCall.note}</p>}
      </a>}
      {waiting ? <p className="open-call-status" role="status">{replacing?.manual
        ? t('replaceSaved')
        : t('replacingCall')}</p>
        : openCall && !openCallDone && !postponed && <div className="open-call-actions">
          {cloud && <button type="button" className="safety-button replace-call" onClick={() => { setReplaceError(''); setAsking(true) }}><RefreshCw aria-hidden="true" />{t('replaceCall')}</button>}
          <button type="button" className="safety-button replace-call" disabled={postponed} onClick={() => { setPostponeReason(''); setPostponing(true) }}><Clock aria-hidden="true" />{t(postponed ? 'postponed' : 'postpone')}</button>
          <button type="button" className="safety-button replace-call applied-call" onClick={applyNow}><Check aria-hidden="true" />{t('applyCall')}</button>
        </div>}
      {!(things.length > 0 || cloud) && appliedLines}
      {(things.length > 0 || cloud) && <div className={`flow-columns ${drag?.active ? 'dragging' : ''}`} ref={columnsRef}>
        <div className="flow-column"><h3>{t('notDone')}</h3><DailyImages cloud={cloud} day={day} adding={newTheme} addingCharacter={newCharacter} doneSlot={doneSlot} /><DailyPrompts cloud={cloud} day={day} adding={newPrompt} onApply={(title, url) => void applyFromPrompt(title, url)}
          seen={seen} onSeen={(item) => void onSeen(seen.some((other) => other.id === item.id) ? seen.filter((other) => other.id !== item.id) : [...seen, item])} applied={appliedHere} doneSlot={doneSlot} onPlaces={setAnswerPlaces}
          later={later} onLater={(item) => void onLater([...later.filter((other) => other.id !== item.id), item])} />{things.filter((thing) => !isFlowDone(thing) && !fixed(thing.id)).map(chip)}</div>
        <div className="flow-column"><h3>{t('done')}</h3>{openCall && postponed && !openCallDone && <a className="open-call open-call-postponed" href={openCall.url} target="_blank" rel="noreferrer">
          <small><Clock aria-hidden="true" />{t('openCall')} · {t('postponed')}</small>
          <strong>{openCall.title}<ExternalLink aria-hidden="true" /></strong>
        </a>}{appliedLines}<div ref={setDoneSlot} className="flow-done-images" />{things.filter(isFlowDone).map(chip)}</div>
      </div>}
    </div>
    {editing && <Backdrop onClose={() => setEditing(null)}><div className="edit-card tasks-dialog" role="dialog" aria-modal="true" aria-labelledby="flow-title">
      <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label={t('cancel')}><X size={18} /></button>
      <h2 id="flow-title">{t('flowSettings')}</h2>
      <TaskForm task={{ id: editing.id, name: editing.name, color: '', category: 'task', usageCount: 0,
        task: { since: editedItem?.since ?? day, schedule: editedItem ? editedItem.schedule ?? { kind: 'daily' } : { kind: 'once', date: day } } }}
        course={false} today={day} language={language} onCancel={() => setEditing(null)} onSave={(newName, schedule) => saveSettings(editing, newName, schedule)} />
    </div></Backdrop>}
    {postponing && openCall && <Backdrop onClose={() => setPostponing(false)}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="postpone-title"
      onSubmit={(event) => { event.preventDefault(); postpone() }}>
      <button type="button" className="modal-close" onClick={() => setPostponing(false)} aria-label={t('cancel')}><X size={18} /></button>
      <h2 id="postpone-title">{t('postponeTitle')}</h2>
      <p className="tasks-empty">{t('postponeHelp')}</p>
      <textarea value={postponeReason} maxLength={1000} rows={4} autoFocus aria-label={t('postponeTitle')} placeholder={t('postponePlaceholder')} onChange={(event) => setPostponeReason(event.target.value)} />
      <div className="edit-actions">
        <button type="button" className="button secondary" onClick={() => setPostponing(false)}>{t('cancel')}</button>
        <button className="button primary"><Clock aria-hidden="true" />{t('postpone')}</button>
      </div>
    </form></Backdrop>}
    {asking && openCall && <Backdrop onClose={() => setAsking(false)}><form className="edit-card tasks-dialog search-dialog" role="dialog" aria-modal="true" aria-labelledby="replace-title"
      onSubmit={(event) => { event.preventDefault(); void replace() }}>
      <button type="button" className="modal-close" onClick={() => setAsking(false)} aria-label={t('cancel')}><X size={18} /></button>
      <h2 id="replace-title">{t('replaceTitle')}</h2>
      <textarea value={reason} maxLength={1000} rows={4} aria-label={t('replaceTitle')} placeholder={t('replacePlaceholder')} onChange={(event) => setReason(event.target.value)} />
      {replaceError && <p className="tasks-empty" role="alert">{replaceError}</p>}
      <div className="edit-actions">
        <button type="button" className="button secondary" onClick={() => setAsking(false)}>{t('cancel')}</button>
        <button className="button primary" disabled={sending}>{t('replaceSend')}</button>
      </div>
    </form></Backdrop>}
    {askWorks && appliedHere(askWorks) && <Backdrop onClose={() => setAskWorks(null)}><div className="edit-card applications-dialog" role="dialog" aria-modal="true" aria-labelledby="works-title">
      <button type="button" className="modal-close" onClick={() => setAskWorks(null)} aria-label={t('cancel')}><X size={18} /></button>
      <h2 id="works-title">{t('whichWorks')}</h2>
      {openCall?.url === askWorks ? <p className="tasks-empty">{appliedHere(askWorks)!.title}</p>
        : <input key={askWorks} defaultValue={appliedHere(askWorks)!.title} maxLength={300} aria-label={t('applicationName')} placeholder={t('applicationName')}
          onBlur={(event) => { const item = appliedHere(askWorks)!; const title = event.target.value.trim(); if (title && title !== item.title) void onApplications(applications.map((other) => other.id === item.id ? { ...other, title } : other)) }} />}
      <AppliedDate item={appliedHere(askWorks)!} applications={applications} language={language} onChange={onApplications} />
      <WorksField item={appliedHere(askWorks)!} applications={applications} saved={savedWorks} onChange={onApplications} />
      <div className="edit-actions">
        {openCall?.url === askWorks && <button type="button" className="button secondary" onClick={() => void notApplied()}>{t('notApplied')}</button>}
        <button type="button" className="button primary" onClick={() => setAskWorks(null)}>{t('done')}</button>
      </div>
    </div></Backdrop>}
    {galleryOpen && cloud && <GalleryDialog cloud={cloud} language={language} onClose={() => setGalleryOpen(false)} />}
    {laterOpen && <LaterDialog items={later} language={language} onChange={onLater} onClose={() => setLaterOpen(false)}
      applied={(url) => Boolean(appliedHere(url))} onApply={(title, url) => { setLaterOpen(false); void applyFromPrompt(title, url) }} />}
    {applicationsOpen && <ApplicationsDialog applications={applications} saved={savedWorks} language={language} onChange={onApplications} onClose={() => setApplicationsOpen(false)} />}
  </section>
}
