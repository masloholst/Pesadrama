import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Calendar } from './Calendar'
import { dayKey, periodBounds, pickDate, type Edge, type MarkedDates, type Period } from './period'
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
      <Calendar key={edge} title={`${t(edge === 'from' ? 'dateFrom' : 'dateTo')}: ${short(dates[edge])}`} selected={dates[edge]} dates={dates} last={dayKey(today)} language={language} onPick={(day) => pick(edge, day)} />)}
  </div>
}
