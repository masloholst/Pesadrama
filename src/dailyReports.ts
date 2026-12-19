import { getDayStart, getGoalGrams } from './logic'
import type { AppSettings, Measurement, Message } from './types'

export type ReportPeriod = 'week' | 'month' | 'all'
const PERIOD_DAYS = { week: 7, month: 30 }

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
    if (period !== 'all' && day < from.getTime()) return null
    if (!days.has(day)) days.set(day, { grams: [], entries: [] })
    return days.get(day)!
  }
  const byTime = (a: { timestamp: number }, b: { timestamp: number }) => a.timestamp - b.timestamp
  for (const item of [...measurements].sort(byTime)) dayOf(item.timestamp)?.grams.push(item.grams)
  for (const item of [...messages].sort(byTime)) {
    if (item.kind !== 'weight' && item.kind !== 'sleep') dayOf(item.timestamp)?.entries.push(item.text.trim())
  }
  return [...days.entries()].sort(([a], [b]) => b - a).map(([day, { grams, entries }]) => {
    const min = Math.min(...grams)
    const max = Math.max(...grams)
    const last = grams[grams.length - 1]
    return {
      day,
      weight: grams.length ? { first: grams[0], last, min, max, change: last - grams[0], range: max - min } : null,
      goal: getGoalGrams(new Date(day), settings),
      entries,
    }
  })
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

/** Round axis limits that fit the entered weights closely, with about four to eight steps. */
export function weightAxis(values: number[]) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const step = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((size) => (high - low) / size < 8.01) ?? 20
  const round = (value: number) => Math.round(value * 100) / 100
  let min = Math.floor(round(low / step)) * step
  let max = Math.ceil(round(high / step)) * step
  if (max - min < step * 2) { min -= step; max += step }
  return { min: round(min), max: round(max), step }
}

/** "+50 g", "−50 g", "0 g" */
export const signedGrams = (grams: number) => `${grams > 0 ? '+' : grams < 0 ? '−' : ''}${Math.abs(grams)} g`
