import { useState } from 'react'
import { ChevronDown, ChevronRight, History } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isYearOpen } from './diary'
import type { DiaryEntry, DiaryYears } from './types'

const yearOf = (entry: DiaryEntry) => Number(entry.id.slice(0, 4))

/** Which past years are open under every date from the start. */
export function PastYearsSetting({ years, open, onChange }: { years: number[]; open: DiaryYears; onChange: (open: DiaryYears) => void }) {
  const { t } = useTranslation()
  const all = years.every((year) => isYearOpen(open, year))
  const toggle = (year: number) => onChange(isYearOpen(open, year)
    ? years.filter((item) => item !== year && isYearOpen(open, item))
    : [...years.filter((item) => isYearOpen(open, item)), year])

  return <div className="past-setting" role="group" aria-label={t('pastYearsSetting')}>
    <p>{t('pastYearsSetting')}</p>
    <button type="button" aria-pressed={all} onClick={() => onChange(all ? [] : 'all')}>{t(all ? 'hideAllYears' : 'showAllYears', { total: years.length })}</button>
    {years.map((year) => <button type="button" key={year} aria-pressed={isYearOpen(open, year)} onClick={() => toggle(year)}>{year}</button>)}
  </div>
}

/** The same date in earlier years: a button, then a list of years that open one by one. */
export function PastYears({ entries, open, onOpenDay }: { entries: DiaryEntry[]; open: DiaryYears; onOpenDay: (day: string) => void }) {
  const { t } = useTranslation()
  const [listOpen, setListOpen] = useState(() => entries.some((entry) => isYearOpen(open, yearOf(entry))))
  const [toggled, setToggled] = useState<number[]>([])

  return <>
    <button type="button" className={`past-button ${entries.length ? '' : 'empty'}`} aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
      <History aria-hidden="true" />{t('pastYears')}{entries.length > 0 && ` (${entries.length})`}</button>
    {listOpen && <div className="past-list">
      {!entries.length && <p className="past-empty">{t('noPastYears')}</p>}
      {entries.map((entry) => {
        const year = yearOf(entry)
        // A tap reverses the default for this date only.
        const shown = isYearOpen(open, year) !== toggled.includes(year)
        return <div key={year}>
          <button type="button" className="past-year" aria-expanded={shown}
            onClick={() => setToggled(toggled.includes(year) ? toggled.filter((item) => item !== year) : [...toggled, year])}>{year}<ChevronDown aria-hidden="true" /></button>
          {shown && <button type="button" className="past-text" onClick={() => onOpenDay(entry.id)}>{entry.lines.filter((line) => line.trim()).map((line, index) => <span key={index}>{line}</span>)}
            {entry.tasks?.map((task) => <span key={task.id}>✓ {task.name}</span>)}
            <small>{t('openPastDay')}<ChevronRight aria-hidden="true" /></small></button>}
        </div>
      })}
    </div>}
  </>
}
