import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dayKey, periodBounds, type Period } from './period'

/** Opens the calendar from anywhere in the field, not only from its small icon. */
function openCalendar(event: React.MouseEvent<HTMLInputElement>) {
  try { event.currentTarget.showPicker() } catch { /* The field still works as usual. */ }
}

/** The last week is the default; the buttons switch to the last month or to two chosen dates, and back. */
export function PeriodPicker({ period, today, onChange }: { period: Period; today: Date; onChange: (period: Period) => void }) {
  const { t } = useTranslation()
  /** Dates in the open fields; they apply when the button is pressed. */
  const [dates, setDates] = useState<{ from: string; to: string } | null>(null)
  const backToWeek = dates !== null || period.kind !== 'week'
  const field = (edge: 'from' | 'to', label: string) => dates && <label>{label}<input type="date" onClick={openCalendar} max={dayKey(today)} value={dates[edge]}
    onChange={(event) => { if (event.target.value) setDates({ ...dates, [edge]: event.target.value }) }} /></label>

  return <div className="period-picker">
    <button type="button" className="safety-button" onClick={() => { setDates(null); onChange({ kind: backToWeek ? 'week' : 'month' }) }}>{t(backToWeek ? 'showWeek' : 'showMonth')}</button>
    <button type="button" className={`safety-button ${dates ? 'primary' : ''}`} aria-expanded={dates !== null}
      onClick={() => { if (dates) onChange({ kind: 'custom', ...dates }); else setDates(periodBounds(period, today)) }}>
      <CalendarDays aria-hidden="true" />{t(dates ? 'showDates' : 'chooseDates')}</button>
    {field('from', t('dateFrom'))}
    {field('to', t('dateTo'))}
  </div>
}
