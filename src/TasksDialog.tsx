import { useState } from 'react'
import { Pencil, Pill, Plus, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { DateField } from './DateField'
import { TimeInput } from './TimeInput'
import { COURSE_DAYS, HOUR_STEPS, MAX_DOSES, courseEnd, defaultHours, doseTimes, doses, isDue, isMissed, lastOccurrence, nextOccurrence } from './tasks'
import { dayLabel } from './period'
import type { DiaryEntry, Tag, TaskSchedule } from './types'

const KINDS = ['daily', 'weekly', 'monthly', 'yearly', 'once'] as const
const NAME_LIMIT = 100
const COURSE_EVERY = [1, 2, 3, 7]
// 2023-01-01 was a Sunday.
const weekdayName = (weekday: number, language: string) => new Date(2023, 0, 1 + weekday).toLocaleDateString(language, { weekday: 'long' })
const monthName = (month: number, language: string) => new Date(2023, month, 1).toLocaleDateString(language, { month: 'long' })
const numbers = (count: number, first = 0) => Array.from({ length: count }, (_, index) => index + first)

interface Props {
  tasks: Tag[]
  entries: DiaryEntry[]
  /** The current day, YYYY-MM-DD. */
  today: string
  language: string
  onSave: (task: Tag | null, name: string, schedule: TaskSchedule) => Promise<void>
  onDelete: (task: Tag) => void
  onClose: () => void
}

export function TasksDialog({ tasks, entries, today, language, onSave, onDelete, onClose }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<Tag | 'new' | 'course' | null>(null)
  const closeForm = () => setForm(null)
  // A task whose date is over stays in the diary, green or red, but not in this list.
  const shown = tasks.filter(({ task }) => task?.schedule.kind === 'once' ? task.schedule.date >= today
    : task?.schedule.kind !== 'course' || courseEnd(task.schedule) >= today)
  const label = (day: string) => dayLabel(day, language, new Date(`${today}T12:00:00`))

  const scheduleText = (schedule: TaskSchedule) => {
    switch (schedule.kind) {
      case 'daily': return t('every_daily')
      case 'weekly': return `${t('every_weekly')} · ${weekdayName(schedule.weekday, language)}`
      case 'monthly': return `${t('every_monthly')} · ${t('dayNumber', { day: schedule.day })}`
      case 'yearly': return `${t('every_yearly')} · ${monthName(schedule.month, language)} ${schedule.day}`
      case 'once': return `${t('every_once')} · ${label(schedule.date)}`
      case 'course': return `${t('courseText', { days: schedule.days, date: label(schedule.start) })} · ${t(`courseEvery_${schedule.every}`)} · ${t(`perDay_${schedule.perDay}`)}${doseTimes(schedule).length ? ` · ${doseTimes(schedule).join(', ')}` : ''}`
    }
  }
  const status = (tag: Tag) => {
    if (doses(tag).some((dose) => isDue(dose, entries, today))) return t('taskNow')
    const next = nextOccurrence(tag.task!.schedule, today)
    if (next) return t('taskNext', { date: label(next) })
    const last = lastOccurrence(tag.task!.schedule, today)
    return last && doses(tag).some((dose) => isMissed(dose, entries, last, today)) ? t('taskMissed', { date: label(last) }) : t('taskDone')
  }

  return <Backdrop onClose={onClose}><div className="edit-card tasks-dialog" role="dialog" aria-modal="true" aria-labelledby="tasks-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('closeTasks')}><X size={18} /></button>
    <h2 id="tasks-title">{t(form === 'new' ? 'newTask' : form === 'course' ? 'addMedicine' : form ? (form.task?.schedule.kind === 'course' ? 'editMedicine' : 'editTask') : 'tasks')}</h2>
    {form ? <TaskForm task={typeof form === 'string' ? null : form} course={form === 'course' || (typeof form !== 'string' && form.task?.schedule.kind === 'course')} today={today} language={language} onCancel={closeForm}
      onSave={async (name, schedule) => { await onSave(typeof form === 'string' ? null : form, name, schedule); closeForm() }} /> : <>
      {!shown.length && <p className="tasks-empty">{t('noTasks')}</p>}
      <ul>{shown.map((tag) => <li key={tag.id}>
        <div><strong>{tag.name}</strong><span>{scheduleText(tag.task!.schedule)}</span><small>{status(tag)}</small></div>
        <button type="button" aria-label={`${t('edit')} ${tag.name}`} onClick={() => setForm(tag)}><Pencil /></button>
        <button type="button" aria-label={`${t('delete')} ${tag.name}`} onClick={() => onDelete(tag)}><Trash2 /></button>
      </li>)}</ul>
      <div className="tasks-add">
        <button type="button" className="safety-button primary" onClick={() => setForm('new')}><Plus aria-hidden="true" />{t('newTask')}</button>
        <button type="button" className="safety-button primary medicine" onClick={() => setForm('course')}><Pill aria-hidden="true" />{t('addMedicine')}</button>
      </div>
    </>}
  </div></Backdrop>
}

export function TaskForm({ task, course, today, language, onSave, onCancel }: {
  task: Tag | null; course: boolean; today: string; language: string; onSave: (name: string, schedule: TaskSchedule) => Promise<void>; onCancel: () => void
}) {
  const { t } = useTranslation()
  const now = new Date(`${today}T12:00:00`)
  const schedule = task?.task?.schedule
  const [name, setName] = useState(task?.name ?? '')
  const [kind, setKind] = useState<TaskSchedule['kind']>(schedule?.kind ?? (course ? 'course' : 'daily'))
  const [start, setStart] = useState(schedule?.kind === 'course' ? schedule.start : today)
  const [days, setDays] = useState(schedule?.kind === 'course' ? String(schedule.days) : '7')
  const [every, setEvery] = useState(schedule?.kind === 'course' ? schedule.every : 1)
  const [perDay, setPerDay] = useState(schedule?.kind === 'course' ? schedule.perDay : 1)
  const [time, setTime] = useState(() => schedule?.kind === 'course' && schedule.time ? schedule.time
    : new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }))
  const [hours, setHours] = useState(schedule?.kind === 'course' ? schedule.hours ?? defaultHours(schedule.perDay) : defaultHours(1))
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  // More doses than fit in a day at this step: the step goes down with them.
  const changePerDay = (count: number) => { setPerDay(count); setHours(defaultHours(count)) }
  const dayCountOk = /^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= COURSE_DAYS
  const [weekday, setWeekday] = useState(schedule?.kind === 'weekly' ? schedule.weekday : now.getDay())
  const [month, setMonth] = useState(schedule?.kind === 'yearly' ? schedule.month : now.getMonth())
  const [day, setDay] = useState(schedule?.kind === 'monthly' || schedule?.kind === 'yearly' ? schedule.day : now.getDate())
  const [date, setDate] = useState(schedule?.kind === 'once' ? schedule.date : today)
  // A leap year, so that February 29 can be chosen.
  const dayCount = kind === 'yearly' ? new Date(2024, month + 1, 0).getDate() : 31
  const chosenDay = Math.min(day, dayCount)

  const chosen = (): TaskSchedule => {
    switch (kind) {
      case 'daily': return { kind }
      case 'weekly': return { kind, weekday }
      case 'monthly': return { kind, day: chosenDay }
      case 'yearly': return { kind, month, day: chosenDay }
      case 'once': return { kind, date }
      case 'course': return { kind, start, days: Number(days), every, perDay, time, ...(perDay > 1 ? { hours } : {}) }
    }
  }
  const select = (label: string, value: number, options: number[], text: (value: number) => string | number, onChange: (value: number) => void) =>
    <label>{label}<select value={value} onChange={(event) => onChange(Number(event.target.value))}>{options.map((item) => <option key={item} value={item}>{text(item)}</option>)}</select></label>

  return <form onSubmit={(event) => { event.preventDefault(); if (name.trim() && (kind !== 'course' || (dayCountOk && timeOk))) void onSave(name.trim(), chosen()) }}>
    <label>{t(course ? 'medicineName' : 'taskName')}<input autoFocus={!task} value={name} maxLength={NAME_LIMIT} onChange={(event) => setName(event.target.value)} required /></label>
    {course ? <>
      <div className="field">{t('courseStart')}<DateField defaultValue={start} language={language} onChange={setStart} /></div>
      <label>{t('courseDays')}<input type="number" inputMode="numeric" min={1} max={COURSE_DAYS} value={days} onChange={(event) => setDays(event.target.value)} required /></label>
      {select(t('howOften'), every, COURSE_EVERY, (value) => t(`courseEvery_${value}`), setEvery)}
      {select(t('timesADay'), perDay, numbers(MAX_DOSES, 1), (value) => t(`perDay_${value}`), changePerDay)}
      <label>{t(perDay > 1 ? 'firstDose' : 'doseTime')}<TimeInput label={t(perDay > 1 ? 'firstDose' : 'doseTime')} defaultValue={time} onChange={setTime} /></label>
      {perDay > 1 && select(t('doseStep'), hours, HOUR_STEPS.filter((step) => step * perDay <= 24), (value) => t('everyHours', { count: value }), setHours)}
      {perDay > 1 && timeOk && <p className="tasks-empty">{doseTimes({ perDay, time, hours }).join(', ')}</p>}
      {start < today && <p className="tasks-empty">{t('courseFromNow')}</p>}
    </> : <label>{t('howOften')}<select value={kind} onChange={(event) => setKind(event.target.value as TaskSchedule['kind'])}>
      {KINDS.map((value) => <option key={value} value={value}>{t(`every_${value}`)}</option>)}</select></label>}
    {kind === 'weekly' && select(t('weekday'), weekday, numbers(7).map((index) => (index + 1) % 7), (value) => weekdayName(value, language), setWeekday)}
    {kind === 'yearly' && select(t('monthOfYear'), month, numbers(12), (value) => monthName(value, language), setMonth)}
    {(kind === 'monthly' || kind === 'yearly') && select(t('dayOfMonth'), chosenDay, numbers(dayCount, 1), (value) => value, setDay)}
    {kind === 'monthly' && chosenDay > 28 && <p className="tasks-empty">{t('shortMonths')}</p>}
    {kind === 'once' && <div className="field">{t('date')}<DateField defaultValue={date} language={language} onChange={setDate} /></div>}
    <div className="edit-actions"><button type="button" className="button secondary" onClick={onCancel}>{t('cancel')}</button><button className="button primary" disabled={!name.trim() || (kind === 'course' && (!dayCountOk || !timeOk))}>{t('save')}</button></div>
  </form>
}
