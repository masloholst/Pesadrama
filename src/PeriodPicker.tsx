import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dayKey, monthDays, periodBounds, pickDate, type Edge, type MarkedDates, type Period } from './period'
import { useSavedView } from './viewMemory'

/** `name` keeps the marked dates of each page apart. */
interface PickerProps { name: string; period: Period; today: Date; language: string; onChange: (period: Period) => void }

const noon = (day: string) => new Date(`${day}T12:00:00`)

/** The last week is the default; the buttons switch to the last month or to two chosen dates, and back. */
export function PeriodPicker({ name, period, today, language, onChange }: PickerProps) {
  const { t } = useTranslation()
  /** Dates marked in the open calendars; they apply when the button is pressed. */
  const [dates, setDates] = useSavedView<MarkedDates | null>(`${name}-dates`, null)
  const backToWeek = dates !== null || period.kind !== 'week'
  const short = (day: string) => noon(day).toLocaleDateString(language, {
    month: 'short', day: 'numeric', year: noon(day).getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
  const applied = periodBounds(period, today)
  const label = dates ? t('showDates') : period.kind === 'custom' ? [...new Set([short(applied.from), short(applied.to)])].join(' – ') : t('chooseDates')

  const pressDates = () => {
    if (dates) onChange({ kind: 'custom', from: dates.from, to: dates.to })
    setDates(dates ? null : applied)
  }
  const pick = (edge: Edge, day: string) => setDates((current) => pickDate(current ?? applied, edge, day))

  return <div className={`period-picker ${dates ? 'open' : ''}`}>
    <button type="button" className="safety-button" onClick={() => { setDates(null); onChange({ kind: backToWeek ? 'week' : 'month' }) }}>{t(backToWeek ? 'showWeek' : 'showMonth')}</button>
    <button type="button" className={`safety-button ${dates ? 'primary' : ''}`} aria-expanded={dates !== null} onClick={pressDates}>
      <CalendarDays aria-hidden="true" />{label}</button>
    {dates && (['from', 'to'] as const).map((edge) =>
      <Calendar key={edge} title={`${t(edge === 'from' ? 'dateFrom' : 'dateTo')}: ${short(dates[edge])}`} selected={dates[edge]} dates={dates} today={today} language={language} onPick={(day) => pick(edge, day)} />)}
  </div>
}

function Calendar({ title, selected, dates, today, language, onPick }: {
  title: string; selected: string; dates: MarkedDates; today: Date; language: string; onPick: (day: string) => void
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
  const last = dayKey(today)
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const days = monthDays(month)
  // 2023-01-01 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) => new Date(2023, 0, 1 + index).toLocaleDateString(language, { weekday: 'short' }).slice(0, 2))

  return <div className="calendar" role="group" aria-label={title}>
    <p className="calendar-title">{title}</p>
    <div className="calendar-month">
      <button type="button" aria-label={t('previousMonth')} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
      <span>{month.toLocaleDateString(language, { month: 'long', year: 'numeric' })}</span>
      <button type="button" aria-label={t('nextMonth')} disabled={days[days.length - 1] >= last} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
    </div>
    <div className="calendar-days">
      {weekdays.map((name) => <span key={name} aria-hidden="true">{name}</span>)}
      {days.map((day, index) => {
        const edge = day === dates.from || day === dates.to
        const state = `${day >= dates.from && day <= dates.to ? 'in-range' : ''} ${day === dates.from ? 'start' : ''} ${day === dates.to ? 'end' : ''}`
        return <button type="button" key={day} data-day={day} className={state} disabled={day > last} aria-pressed={edge}
          aria-label={noon(day).toLocaleDateString(language, { month: 'long', day: 'numeric', year: 'numeric' })}
          style={index === 0 ? { gridColumnStart: month.getDay() + 1 } : undefined} onClick={() => onPick(day)}><i>{Number(day.slice(8))}</i></button>
      })}
    </div>
  </div>
}
