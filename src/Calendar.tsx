import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { monthDays, type MarkedDates } from './period'

const noon = (day: string) => new Date(`${day}T12:00:00`)

/** One month; the days from `dates.from` to `dates.to` are marked. Days after `last` cannot be chosen. */
export function Calendar({ title, selected, dates, last, marked, language, onPick }: {
  /** Days with something on them get a dot. */
  title: string; selected: string; dates: MarkedDates; last?: string; marked?: Set<string>; language: string; onPick: (day: string) => void
}) {
  const { t } = useTranslation()
  const monthOf = (day: string) => new Date(noon(day).getFullYear(), noon(day).getMonth(), 1)
  const [month, setMonth] = useState(() => monthOf(selected))
  // A date set from the other calendar brings its month into view.
  const [shownDate, setShownDate] = useState(selected)
  if (shownDate !== selected) {
    setShownDate(selected)
    setMonth(monthOf(selected))
  }
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const days = monthDays(month)
  // 2023-01-01 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) => new Date(2023, 0, 1 + index).toLocaleDateString(language, { weekday: 'short' }).slice(0, 2))

  return <div className="calendar" role="group" aria-label={title}>
    <p className="calendar-title">{title}</p>
    <div className="calendar-month">
      <button type="button" aria-label={t('previousMonth')} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
      <span>{month.toLocaleDateString(language, { month: 'long', year: 'numeric' })}</span>
      <button type="button" aria-label={t('nextMonth')} disabled={last !== undefined && days[days.length - 1] >= last} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
    </div>
    <div className="calendar-days">
      {weekdays.map((name) => <span key={name} aria-hidden="true">{name}</span>)}
      {days.map((day, index) => {
        const edge = day === dates.from || day === dates.to
        const state = `${day >= dates.from && day <= dates.to ? 'in-range' : ''} ${day === dates.from ? 'start' : ''} ${day === dates.to ? 'end' : ''} ${marked?.has(day) ? 'marked' : ''}`
        return <button type="button" key={day} data-day={day} className={state} disabled={last !== undefined && day > last} aria-pressed={edge}
          aria-label={noon(day).toLocaleDateString(language, { month: 'long', day: 'numeric', year: 'numeric' })}
          style={index === 0 ? { gridColumnStart: month.getDay() + 1 } : undefined} onClick={() => onPick(day)}><i>{Number(day.slice(8))}</i></button>
      })}
    </div>
  </div>
}
