import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, FileSpreadsheet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { diaryDays, diaryLines, filledDiary, groupByDate, pastDiaryYears, tagInsertion } from './diary'
import { downloadDiary } from './excelReport'
import { dayKey, dayLabel, periodBounds, type Period } from './period'
import { PeriodPicker } from './PeriodPicker'
import { PastYears, PastYearsSetting } from './PastYears'
import { TagCloud } from './TagCloud'
import { useSavedView } from './viewMemory'
import type { DiaryEntry, DiaryYears, Tag } from './types'

const LINE_LIMIT = 1000

interface Props {
  entries: DiaryEntry[]
  today: Date
  language: string
  openYears: DiaryYears
  onOpenYears: (years: DiaryYears) => void
  onSave: (day: string, lines: string[]) => Promise<void>
  onError: (message: string) => void
  tags: Tag[]
  onAddTag: () => void
  onTagOptions: (tag: Tag) => void
  onDeleteTag: (tag: Tag) => void
  onReorderTags: (ids: string[]) => Promise<void>
}

export function DiaryPage({ entries, today, language, openYears, onOpenYears, onSave, onError, tags, onAddTag, onTagOptions, onDeleteTag, onReorderTags }: Props) {
  const { t } = useTranslation()
  const [period, setPeriod] = useSavedView<Period>('diary-period', { kind: 'week' })
  const [tagsOpen, setTagsOpen] = useSavedView('diary-tags-open', true)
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
    {years.length > 0 && <PastYearsSetting years={years} open={openYears} onChange={onOpenYears} />}
    {!days.length && <p className="reports-empty">{t('diaryEmpty')}</p>}
    {days.map((day) => {
      const past = (sameDate.get(day.slice(5)) ?? []).filter((entry) => entry.id < day)
      return <DiaryDay key={day} title={day === dayKey(today) ? `${t('today')} · ${dayLabel(day, language, today)}` : dayLabel(day, language, today)}
        lines={diaryLines(byDay.get(day))} onSave={(lines) => onSave(day, lines)}>
        {/* The key starts the date afresh when the setting changes or more years arrive. */}
        <PastYears key={`${openYears}-${past.length}`} entries={past} open={openYears} />
      </DiaryDay>
    })}
  </section></div>
  {/* Keeps the cursor in the line while a tag is tapped. */}
  <div className="composer diary-tags" onMouseDown={(event) => event.preventDefault()}>
    <button type="button" className="tags-toggle" aria-expanded={tagsOpen} onClick={() => setTagsOpen(!tagsOpen)}>{t('diaryTags')}{tags.length > 0 && ` (${tags.length})`}<ChevronDown aria-hidden="true" /></button>
    {tagsOpen && <TagCloud tags={tags} onTap={insertTag} onOptions={onTagOptions} onDelete={onDeleteTag} onReorder={onReorderTags}>
      <button type="button" className="tag-add" onClick={onAddTag}>{t('addTag')}</button>
    </TagCloud>}
  </div></>
}

/** Hints in empty lines. */
const LINE_HINTS = ['hintDid', 'hintHappened', 'hintIdeas', 'hintProblems', 'hintWishes']

function DiaryDay({ title, children, lines, onSave }: { title: string; children: React.ReactNode; lines: string[]; onSave: (lines: string[]) => Promise<void> }) {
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

  return <article className="diary-day">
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
  </article>
}
