import { useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, FileSpreadsheet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dayKey, diaryDays, diaryLines, filledDiary, tagInsertion } from './diary'
import { downloadDiary } from './excelReport'
import { TagCloud } from './TagCloud'
import type { DiaryEntry, Tag } from './types'

const LINE_LIMIT = 1000

interface Props {
  entries: DiaryEntry[]
  today: Date
  language: string
  onSave: (day: string, lines: string[]) => Promise<void>
  onError: (message: string) => void
  tags: Tag[]
  onAddTag: () => void
  onTagOptions: (tag: Tag) => void
  onDeleteTag: (tag: Tag) => void
  onReorderTags: (ids: string[]) => Promise<void>
}

export function DiaryPage({ entries, today, language, onSave, onError, tags, onAddTag, onTagOptions, onDeleteTag, onReorderTags }: Props) {
  const { t } = useTranslation()
  const [showArchive, setShowArchive] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  /** Distance from the bottom to keep when older days appear above. */
  const fromBottom = useRef(0)
  const filled = filledDiary(entries)
  const { recent, archive } = diaryDays(entries, today)
  const byDay = new Map(entries.map((entry) => [entry.id, entry]))
  const label = (day: string) => {
    const date = new Date(`${day}T12:00:00`)
    return date.toLocaleDateString(language, { weekday: 'short', month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
  }

  // The newest day is at the bottom, so every view opens there.
  useLayoutEffect(() => {
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight - fromBottom.current
    fromBottom.current = 0
  }, [showAll, showArchive])

  const toggleArchive = () => {
    const element = scroller.current
    if (element) fromBottom.current = element.scrollHeight - element.scrollTop
    setShowArchive(!showArchive)
  }

  /** Into the line being edited, otherwise into the first empty line of today. */
  const insertTag = (tag: Tag) => {
    const active = document.activeElement
    const editing = active instanceof HTMLTextAreaElement && scroller.current?.contains(active) ? active : null
    const todayLines = [...scroller.current?.querySelectorAll<HTMLTextAreaElement>('.diary-day:last-of-type .diary-line') ?? []]
    const line = editing ?? todayLines.find((item) => !item.value.trim()) ?? todayLines[todayLines.length - 1]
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

  const download = <button className="safety-button primary diary-download" disabled={!filled.length}
    onClick={() => { downloadDiary(entries, `pesadrama-diary-${dayKey(today)}.xlsx`).catch(() => onError(t('excelFailed'))) }}>
    <FileSpreadsheet aria-hidden="true" />{t('downloadAll')}</button>

  if (showAll) return <div ref={scroller} className="diary-scroll"><section className="page-section diary-page" aria-label={t('allByDate')}>
    <button className="diary-link diary-back" onClick={() => setShowAll(false)}><ChevronLeft aria-hidden="true" />{t('backToDiary')}</button>
    {!filled.length && <p className="reports-empty">{t('diaryEmpty')}</p>}
    {[...filled].reverse().map((entry) => <article className="diary-entry" key={entry.id}>
      <h2>{label(entry.id)}</h2>
      {entry.lines.filter((line) => line.trim()).map((line, index) => <p key={index}>{line}</p>)}
    </article>)}
    {download}
  </section></div>

  return <><div ref={scroller} className="diary-scroll"><section className="page-section diary-page" aria-label={t('diary')}>
    <button className="diary-link" onClick={() => setShowAll(true)}><CalendarDays aria-hidden="true" />{t('viewAllByDate')}</button>
    {download}
    {archive.length > 0 && <button className="safety-button diary-more" aria-expanded={showArchive} onClick={toggleArchive}>
      {showArchive ? t('showLess') : t('showMore', { total: archive.length })}</button>}
    {[...(showArchive ? archive : []), ...recent].map((day) =>
      <DiaryDay key={day} title={day === dayKey(today) ? `${t('today')} · ${label(day)}` : label(day)} lines={diaryLines(byDay.get(day))} onSave={(lines) => onSave(day, lines)} />)}
  </section></div>
  {/* Keeps the cursor in the line while a tag is tapped. */}
  <div className="composer diary-tags" onMouseDown={(event) => event.preventDefault()}>
    <TagCloud tags={tags} onTap={insertTag} onOptions={onTagOptions} onDelete={onDeleteTag} onReorder={onReorderTags} />
    <button type="button" className="tag-add" onClick={onAddTag}>{t('addTag')}</button>
  </div></>
}

function DiaryDay({ title, lines, onSave }: { title: string; lines: string[]; onSave: (lines: string[]) => Promise<void> }) {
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
    <h2>{title}</h2>
    <ol ref={container} onBlur={finish}>
      {shown.map((line, index) => <li key={index}>
        <span aria-hidden="true">{index + 1}</span>
        <div className="diary-field" data-text={line}>
          <textarea className="diary-line" rows={1} maxLength={LINE_LIMIT} value={line} aria-label={t('diaryLine', { day: title, number: index + 1 })}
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
