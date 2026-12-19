import { getDayStart, getGoalGrams } from './logic'
import type { AppSettings, Measurement, Message } from './types'

export type ReportPeriod = 'week' | 'month' | 'all'
const PERIOD_DAYS = { week: 7, month: 30 }

/** `first` is the last weight of the previous measured day; min, max and range cover the day itself. */
export interface DayWeight { first: number; last: number; min: number; max: number; change: number; range: number }
export interface DailyReport {
  /** Start of the day, in milliseconds. */
  day: number
  weight: DayWeight | null
  goal: number | null
  /** Food, drinks and notes in the order they were written. */
  entries: string[]
}

/** One report per day with a weight, food, drink or note; newest first. */
export function buildDailyReports({ messages, measurements, settings, period, now }: {
  messages: Message[]
  measurements: Measurement[]
  settings: AppSettings
  period: ReportPeriod
  now: number
}): DailyReport[] {
  const from = new Date(getDayStart(now, settings.dayStart))
  if (period !== 'all') from.setDate(from.getDate() - PERIOD_DAYS[period] + 1)
  const days = new Map<number, { grams: number[]; entries: string[] }>()
  const dayOf = (timestamp: number) => {
    const day = getDayStart(timestamp, settings.dayStart)
    if (!days.has(day)) days.set(day, { grams: [], entries: [] })
    return days.get(day)!
  }
  const byTime = (a: { timestamp: number }, b: { timestamp: number }) => a.timestamp - b.timestamp
  for (const item of [...measurements].sort(byTime)) dayOf(item.timestamp).grams.push(item.grams)
  for (const item of [...messages].sort(byTime)) {
    if (item.kind !== 'weight' && item.kind !== 'sleep') dayOf(item.timestamp).entries.push(item.text.trim())
  }
  let previous: number | null = null
  const reports = [...days.entries()].sort(([a], [b]) => a - b).map(([day, { grams, entries }]) => {
    const min = Math.min(...grams)
    const max = Math.max(...grams)
    const last = grams[grams.length - 1]
    const first = previous ?? grams[0]
    if (grams.length) previous = last
    return {
      day,
      weight: grams.length ? { first, last, min, max, change: last - first, range: max - min } : null,
      goal: getGoalGrams(new Date(day), settings),
      entries,
    }
  })
  return reports.filter(({ day }) => period === 'all' || day >= from.getTime()).reverse()
}

/** "Coffee", "Nuggets", "2 cookies" → "Coffee, nuggets, 2 cookies." */
export function entriesSentence(entries: string[]) {
  const text = entries.filter(Boolean).map((entry, index) => {
    const isAcronym = entry.length > 1 && entry[1] !== entry[1].toLowerCase()
    const first = index === 0 ? entry[0].toUpperCase() : isAcronym ? entry[0] : entry[0].toLowerCase()
    return first + entry.slice(1).replace(/\.$/, '')
  }).join(', ')
  return text && !/[!?…]$/.test(text) ? `${text}.` : text
}

const MAX_AXIS_STEPS = 14

/**
 * Weight axis in grams: one division is the daily step of the goal (a multiple of it when
 * the weights are too far apart), with a spare division above and below for the markers.
 */
export function weightAxis(grams: number[], dailyStep: number) {
  const low = Math.min(...grams)
  const high = Math.max(...grams)
  let step = Math.max(1, Math.round(dailyStep))
  for (let scale = 1; (high - low) / step > MAX_AXIS_STEPS - 3; scale *= 10) {
    const size = [1, 2, 5].find((factor) => (high - low) / (dailyStep * factor * scale) <= MAX_AXIS_STEPS - 3)
    step = Math.max(1, Math.round(dailyStep)) * (size ?? 10) * scale
    if (size) break
  }
  const min = (Math.floor(low / step) - 1) * step
  const max = (Math.ceil(high / step) + 1) * step
  return { min, max, step, steps: Math.round((max - min) / step) }
}

/** "+50 g", "−50 g", "0 g" */
export const signedGrams = (grams: number) => `${grams > 0 ? '+' : grams < 0 ? '−' : ''}${Math.abs(grams)} g`
