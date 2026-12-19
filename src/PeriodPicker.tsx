import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dayKey, periodBounds, type Period } from './period'

/** Opens the calendar from anywhere in the field, not only from its small icon. */
function openCalendar(event: React.MouseEvent<HTMLInputElement>) {
  try { event.currentTarget.showPicker() } catch { /* The field still works as usual. */ }
}

/** The last week is the default; the buttons switch to the last month or to two chosen dates and back. */
export function PeriodPicker({ period, today, onChange }: { period: Period; today: Date; onChange: (period: Period) => void }) {
  const { t } = useTranslation()
  const month = period.kind === 'month'
  const custom = period.kind === 'custom'
  const date = (edge: 'from' | 'to', label: string) => custom && <label>{label}<input type="date" onClick={openCalendar} max={dayKey(today)} value={period[edge]}
    onChange={(event) => { if (event.target.value) onChange({ ...period, [edge]: event.target.value }) }} /></label>

  return <div className="period-picker">
    <button type="button" className="safety-button" aria-pressed={month} onClick={() => onChange({ kind: month ? 'week' : 'month' })}>{t(month ? 'showWeek' : 'showMonth')}</button>
    <button type="button" className="safety-button" aria-expanded={custom} onClick={() => onChange(custom ? { kind: 'week' } : { kind: 'custom', ...periodBounds(period, today) })}>
      <CalendarDays aria-hidden="true" />{t(custom ? 'closeDates' : 'chooseDates')}</button>
    {date('from', t('dateFrom'))}
    {date('to', t('dateTo'))}
  </div>
}
