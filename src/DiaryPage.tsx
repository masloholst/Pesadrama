import { useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, CircleAlert, FileSpreadsheet, FileUp, Settings, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { diaryDays, diaryLines, filledDiary, groupByDate, pastDiaryYears, tagInsertion } from './diary'
import { LINE_LIMIT, type ImportedDay } from './diaryImport'
import { DiaryImportDialog } from './DiaryImportDialog'
import { downloadDiary } from './excelReport'
import { dayKey, dayLabel, daysBefore, periodBounds, type Period } from './period'
import { PeriodPicker } from './PeriodPicker'
import { PastYears, PastYearsSetting } from './PastYears'
import { doses, isDue, isMissed } from './tasks'
import { TagCloud } from './TagCloud'
import { useSavedView } from './viewMemory'
import type { DiaryEntry, DiaryYears, DoneTask, Tag } from './types'

/** Days shown before and after a day opened from past years. */
const NEIGHBOUR_DAYS = 3

interface Props {
  entries: DiaryEntry[]
  today: Date
  language: string
  openYears: DiaryYears
  onOpenYears: (years: DiaryYears) => void
  onSave: (day: string, change: { lines?: string[]; tasks?: DoneTask[] }) => Promise<void>
  onImport: (days: ImportedDay[]) => Promise<boolean>
  tasks: Tag[]
  onTaskSettings: () => void
  onTagSettings: () => void
  onError: (message: string) => void
  tags: Tag[]
  onTagOptions: (tag: Tag) => void
  onReorderTags: (ids: string[]) => Promise<void>
}

export function DiaryPage({ entries, today, language, openYears, onOpenYears, onSave, onError, onImport, tasks, onTaskSettings, onTagSettings, tags, onTagOptions, onReorderTags }: Props) {
  const { t } = useTranslation()
  const [period, setPeriod] = useSavedView<Period>('diary-period', { kind: 'week' })
  const [tagsOpen, setTagsOpen] = useSavedView('diary-tags-open', true)
  const [tasksOpen, setTasksOpen] = useSavedView('diary-tasks-open', true)
  const [importing, setImporting] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const days = diaryDays(entries, today, period)
  const bounds = periodBounds(period, today)
  const filled = filledDiary(entries)
  const downloadable = period.kind === 'custom' ? filled.filter((entry) => entry.id >= bounds.from && entry.id <= bounds.to) : filled
  const years = pastDiaryYears(entries, today)
  const sameDate = groupByDate(entries)
  const byDay = new Map(entries.map((entry) => [entry.id, entry]))
  // The newest day is at the bottom, so the diary opens there.
  useLayoutEffect(() => { scroller.current?.scrollTo(0, scroller.current.scrollHeight) }, [])

  // The chosen day opens with its neighbours and is scrolled to once they are on the page.
  const dayToShow = useRef<string | null>(null)
  const openDay = (day: string) => {
    const date = new Date(`${day}T12:00:00`)
    const end = daysBefore(date, -NEIGHBOUR_DAYS)
    const last = dayKey(today)
    dayToShow.current = day
    setPeriod({ kind: 'custom', from: daysBefore(date, NEIGHBOUR_DAYS), to: end < last ? end : last })
  }
  useLayoutEffect(() => {
    if (dayToShow.current) scroller.current?.querySelector(`[data-day="${dayToShow.current}"].diary-day`)?.scrollIntoView({ block: 'start' })
    dayToShow.current = null
  }, [period])

  const importDays = async (imported: ImportedDay[]) => {
    if (!await onImport(imported)) return
    setImporting(false)
    setPeriod({ kind: 'custom', from: imported[0].id, to: imported[imported.length - 1].id })
    scroller.current?.scrollTo(0, 0)
  }

  // Tasks go to the newest shown day, which is today unless other dates are chosen.
  const taskDay = days[days.length - 1]
  const doseTasks = tasks.flatMap(doses)
  const dueTasks = taskDay ? doseTasks.filter((task) => isDue(task, entries, taskDay)) : []
  const doneTasks = (day: string) => byDay.get(day)?.tasks ?? []
  const addTask = async ({ id, name }: Tag) => {
    await onSave(taskDay, { tasks: [...doneTasks(taskDay), { id, name }] })
    scroller.current?.querySelector('.diary-day:last-of-type .done-tasks')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  /** Into the line being edited, otherwise into the first empty line of the newest shown day. */
  const insertTag = (tag: Tag) => {
    const active = document.activeElement
    const editing = active instanceof HTMLTextAreaElement && scroller.current?.contains(active) ? active : null
    const newestLines = [...scroller.current?.querySelectorAll<HTMLTextAreaElement>('.diary-day:last-of-type .diary-line') ?? []]
    const line = editing ?? newestLines.find((item) => !item.value.trim()) ?? newestLines[newestLines.length - 1]
    if (!line) return
    const start = editing ? line.selectionStart : line.value.length
    const end = editing ? line.selectionEnd : line.value.length
    const inserted = tagInsertion(line.value.slice(0, start), line.value.slice(end), tag.name)
    if (line.value.length - (end - start) + inserted.length > LINE_LIMIT) return
    line.setRangeText(inserted, start, end, 'end')
    // Goes through the same path as typing.
    line.dispatchEvent(new Event('input', { bubbles: true }))
    if (!editing) line.scrollIntoView({ block: 'nearest' })
  }

  return <><div ref={scroller} className="diary-scroll"><section className="page-section diary-page" aria-label={t('diary')}>
    <PeriodPicker name="diary" period={period} today={today} language={language} onChange={setPeriod} />
    <button className="safety-button primary diary-download" disabled={!downloadable.length}
      onClick={() => { downloadDiary(downloadable, `pesadrama-diary-${dayKey(today)}.xlsx`).catch(() => onError(t('excelFailed'))) }}>
      <FileSpreadsheet aria-hidden="true" />{t(period.kind === 'custom' ? 'downloadDates' : 'downloadAll')}</button>
    <button className="safety-button diary-import" onClick={() => setImporting(true)}><FileUp aria-hidden="true" />{t('importDiary')}</button>
    {years.length > 0 && <PastYearsSetting years={years} open={openYears} onChange={onOpenYears} />}
    {!days.length && <p className="reports-empty">{t('diaryEmpty')}</p>}
    {days.map((day) => {
      const past = (sameDate.get(day.slice(5)) ?? []).filter((entry) => entry.id < day)
      return <DiaryDay key={day} day={day} title={day === dayKey(today) ? `${t('today')} · ${dayLabel(day, language, today)}` : dayLabel(day, language, today)}
        lines={diaryLines(byDay.get(day))} onSave={(lines) => onSave(day, { lines })}
        tasks={doneTasks(day)} onRemoveTask={(id) => void onSave(day, { tasks: doneTasks(day).filter((task) => task.id !== id) })}
        missed={doseTasks.filter((task) => isMissed(task, entries, day, dayKey(today)))} onDoTask={(task) => void onSave(day, { tasks: [...doneTasks(day), { id: task.id, name: task.name }] })}>
        {/* The key starts the date afresh when the setting changes or more years arrive. */}
        <PastYears key={`${openYears}-${past.length}`} entries={past} open={openYears} onOpenDay={openDay} />
      </DiaryDay>
    })}
  </section></div>
  {importing && <DiaryImportDialog filled={new Set(entries.filter((entry) => entry.lines.some((line) => line.trim())).map((entry) => entry.id))} today={dayKey(today)} language={language} onImport={importDays} onClose={() => setImporting(false)} />}
  {/* Keeps the cursor in the line while a tag is tapped. */}
  <div className="composer diary-tags" onMouseDown={(event) => event.preventDefault()}>
    <div className="tasks-bar">
      <button type="button" className="tasks-settings" aria-label={t('taskSettings')} onClick={onTaskSettings}><Settings aria-hidden="true" /></button>
      <button type="button" className="tags-toggle tasks-toggle" aria-expanded={tasksOpen} onClick={() => setTasksOpen(!tasksOpen)}>
        {t('tasks')}{taskDay && taskDay !== dayKey(today) && ` · ${dayLabel(taskDay, language, today)}`}{dueTasks.length > 0 && ` (${dueTasks.length})`}<ChevronDown aria-hidden="true" /></button>
    </div>
    {tasksOpen && <div className="tasks-list">
      {dueTasks.map((task) => <button type="button" key={task.id} className="task-chip" onClick={() => void addTask(task)}>{task.name}</button>)}
      {!dueTasks.length && <p className="tasks-empty">{t(tasks.length ? 'noTasksNow' : 'noTasks')}</p>}
    </div>}
    <div className="tasks-bar">
      <button type="button" className="tasks-settings tags-settings" aria-label={t('tagSettings')} onClick={onTagSettings}><Settings aria-hidden="true" /></button>
      <button type="button" className="tags-toggle" aria-expanded={tagsOpen} onClick={() => setTagsOpen(!tagsOpen)}>{t('diaryTags')}{tags.length > 0 && ` (${tags.length})`}<ChevronDown aria-hidden="true" /></button>
    </div>
    {tagsOpen && (tags.length ? <TagCloud tags={tags} onTap={insertTag} onOptions={onTagOptions} onReorder={onReorderTags} />
      : <p className="tasks-empty">{t('noTags')}</p>)}
  </div></>
}

/** Hints in empty lines. */
const LINE_HINTS = ['hintDid', 'hintHappened', 'hintIdeas', 'hintProblems', 'hintWishes']

function DiaryDay({ day, title, children, lines, onSave, tasks, onRemoveTask, missed, onDoTask }: { day: string; tasks: DoneTask[]; onRemoveTask: (id: string) => void; missed: Tag[]; onDoTask: (task: Tag) => void; title: string; children: React.ReactNode; lines: string[]; onSave: (lines: string[]) => Promise<void> }) {
  const { t } = useTranslation()
  // While the day is being edited the typed text is shown, so an arriving sync cannot disturb it.
  const [draft, setDraft] = useState<string[] | null>(null)
  const lastSave = useRef<Promise<void>>(Promise.resolve())
  const container = useRef<HTMLOListElement>(null)
  const shown = draft ?? lines

  const finish = () => {
    const save = lastSave.current
    void save.then(() => {
      if (save === lastSave.current && !container.current?.contains(document.activeElement)) setDraft(null)
    })
  }
  const change = (index: number, value: string) => {
    const next = shown.map((line, position) => position === index ? value.replace(/\n/g, ' ') : line)
    setDraft(next)
    lastSave.current = onSave(next)
    finish()
  }

  return <article className="diary-day" data-day={day}>
    <header><h2>{title}</h2>{children}</header>
    <ol ref={container} onBlur={finish}>
      {shown.map((line, index) => <li key={index}>
        <span aria-hidden="true">{index + 1}</span>
        <div className="diary-field" data-text={line || t(LINE_HINTS[index])}>
          <textarea className="diary-line" rows={1} maxLength={LINE_LIMIT} value={line} placeholder={t(LINE_HINTS[index])} aria-label={t('diaryLine', { day: title, number: index + 1 })}
            enterKeyHint={index < shown.length - 1 ? 'next' : 'done'}
            onChange={(event) => change(index, event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              const next = container.current?.querySelectorAll('textarea')[index + 1]
              if (next) next.focus()
              else event.currentTarget.blur()
            }} />
        </div>
      </li>)}
    </ol>
    {tasks.length + missed.length > 0 && <ul className="done-tasks" aria-label={t('doneTasks')}>{tasks.map((task) => <li key={task.id}>
      <Check aria-hidden="true" /><span>{task.name}</span>
      <button type="button" aria-label={t('returnTask', { name: task.name })} onClick={() => onRemoveTask(task.id)}><X aria-hidden="true" /></button>
    </li>)}
      {/* A missed task is not stored: it is worked out from its schedule. A tap marks it done on that day. */}
      {missed.map((task) => <li key={task.id} className="missed"><button type="button" aria-label={t('markDone', { name: task.name })} onClick={() => onDoTask(task)}>
        <CircleAlert aria-hidden="true" /><span>{task.name}</span></button></li>)}</ul>}
  </article>
}
