import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { diaryDays, diaryLines } from './diary'
import type { DiaryEntry } from './types'

interface Props {
  entries: DiaryEntry[]
  today: Date
  language: string
  onSave: (day: string, lines: string[]) => Promise<void>
}

export function DiaryPage({ entries, today, language, onSave }: Props) {
  const { t } = useTranslation()
  const [showArchive, setShowArchive] = useState(false)
  const { recent, archive } = diaryDays(entries, today)
  const byDay = new Map(entries.map((entry) => [entry.id, entry]))
  const label = (day: string) => {
    const date = new Date(`${day}T12:00:00`)
    return date.toLocaleDateString(language, { weekday: 'short', month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
  }

  return <section className="page-section diary-page" aria-label={t('diary')}>
    {[...recent, ...(showArchive ? archive : [])].map((day, index) =>
      <DiaryDay key={day} title={index === 0 ? `${t('today')} · ${label(day)}` : label(day)} lines={diaryLines(byDay.get(day))} onSave={(lines) => onSave(day, lines)} />)}
    {archive.length > 0 && <button className="safety-button reports-more" aria-expanded={showArchive} onClick={() => setShowArchive(!showArchive)}>
      {showArchive ? t('showLess') : t('showMore', { total: archive.length })}</button>}
  </section>
}

function DiaryDay({ title, lines, onSave }: { title: string; lines: string[]; onSave: (lines: string[]) => Promise<void> }) {
  const { t } = useTranslation()
  // While the day is being edited the typed text is shown, so an arriving sync cannot disturb it.
  const [draft, setDraft] = useState<string[] | null>(null)
  const lastSave = useRef<Promise<void>>(Promise.resolve())
  const container = useRef<HTMLOListElement>(null)
  const shown = draft ?? lines

  const change = (index: number, value: string) => {
    const next = shown.map((line, position) => position === index ? value.replace(/\n/g, ' ') : line)
    setDraft(next)
    lastSave.current = onSave(next)
  }
  const finish = () => {
    const save = lastSave.current
    void save.then(() => {
      if (save === lastSave.current && !container.current?.contains(document.activeElement)) setDraft(null)
    })
  }

  return <article className="diary-day">
    <h2>{title}</h2>
    <ol ref={container} onBlur={finish}>
      {shown.map((line, index) => <li key={index}>
        <span aria-hidden="true">{index + 1}</span>
        <div className="diary-field" data-text={line}>
          <textarea className="diary-line" rows={1} maxLength={1000} value={line} aria-label={t('diaryLine', { day: title, number: index + 1 })}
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
