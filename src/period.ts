/** Days are written as YYYY-MM-DD, so they compare as strings. */
export type Period = { kind: 'week' | 'month' } | { kind: 'custom'; from: string; to: string }

export const RECENT_DAYS = 7
const MONTH_DAYS = 30

const pad = (value: number) => String(value).padStart(2, '0')
export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const daysBefore = (date: Date, days: number) => dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - days))

/** Every day of the month that `date` is in. */
export function monthDays(date: Date) {
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  return Array.from({ length: count }, (_, index) => dayKey(new Date(date.getFullYear(), date.getMonth(), index + 1)))
}

/** First and last day of the period, both included. */
export function periodBounds(period: Period, today: Date) {
  if (period.kind === 'custom') return period.from <= period.to ? { from: period.from, to: period.to } : { from: period.to, to: period.from }
  return { from: daysBefore(today, (period.kind === 'week' ? RECENT_DAYS : MONTH_DAYS) - 1), to: dayKey(today) }
}

/** "Sat, Dec 19"; the year only when it is not the current one. */
export function dayLabel(day: string, language: string, today: Date) {
  const date = new Date(`${day}T12:00:00`)
  return date.toLocaleDateString(language, { weekday: 'short', month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}
