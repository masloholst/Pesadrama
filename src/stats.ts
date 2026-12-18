import { getDayStart, getGoalGrams } from './logic'
import type { AppSettings, EntryKind, Measurement, Message, SleepSession, Tag } from './types'

export type StatsPeriod = '7' | '30' | '90' | '365' | 'all'

/** Tolerance around the goal for the "maintain" direction. */
export const MAINTAIN_TOLERANCE_GRAMS = 500

export interface DailyWeight {
  day: number
  first: number
  firstAt: number
  last: number
  min: number
  max: number
  count: number
}

export interface WeightPoint {
  grams: number
  timestamp: number
}

export interface PeriodStats {
  from: number
  to: number
  totalDays: number
  weight: {
    measuredDays: number
    start: WeightPoint | null
    end: WeightPoint | null
    change: number | null
    trendPerWeek: number | null
    averageMorning: number | null
    min: WeightPoint | null
    max: WeightPoint | null
    averageDailyRange: number | null
  }
  goal: { evaluatedDays: number; onTrackDays: number } | null
  sleep: {
    nights: number
    averageMinutes: number | null
    shortestMinutes: number | null
    longestMinutes: number | null
  }
  activity: {
    entries: number
    activeDays: number
    streak: number
    byKind: Record<EntryKind, number>
  }
  topTags: { tag: Tag; count: number }[]
}

const DAY_MS = 86400000

function shiftDays(dayStartTimestamp: number, days: number) {
  const date = new Date(dayStartTimestamp)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

/** Whole calendar days between two day starts, robust to DST shifts. */
function daysBetween(fromDay: number, toDay: number) {
  return Math.round((toDay - fromDay) / DAY_MS)
}

export function groupDailyWeights(measurements: Measurement[], dayStart: string): DailyWeight[] {
  const groups = new Map<number, Measurement[]>()
  for (const measurement of measurements) {
    const day = getDayStart(measurement.timestamp, dayStart)
    const group = groups.get(day)
    if (group) group.push(measurement)
    else groups.set(day, [measurement])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, items]) => {
      const sorted = [...items].sort((a, b) => a.timestamp - b.timestamp)
      const grams = sorted.map((item) => item.grams)
      return { day, first: grams[0], firstAt: sorted[0].timestamp, last: grams.at(-1)!, min: Math.min(...grams), max: Math.max(...grams), count: grams.length }
    })
}

/** Least-squares slope of grams over days, scaled to one week. */
export function weeklyTrend(points: { day: number; grams: number }[]): number | null {
  if (points.length < 2) return null
  const origin = points[0].day
  const xs = points.map((point) => daysBetween(origin, point.day))
  const ys = points.map((point) => point.grams)
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length
  let numerator = 0
  let denominator = 0
  for (let index = 0; index < xs.length; index += 1) {
    numerator += (xs[index] - meanX) * (ys[index] - meanY)
    denominator += (xs[index] - meanX) ** 2
  }
  if (denominator === 0) return null
  return Math.round((numerator / denominator) * 7)
}

export function getPeriodRange(period: StatsPeriod, timestamps: number[], dayStart: string, referenceTime: number) {
  const today = getDayStart(referenceTime, dayStart)
  if (period === 'all') {
    const earliest = timestamps.length ? Math.min(...timestamps) : referenceTime
    const from = Math.min(today, getDayStart(earliest, dayStart))
    return { from, to: referenceTime, totalDays: daysBetween(from, today) + 1 }
  }
  const days = Number(period)
  return { from: shiftDays(today, -(days - 1)), to: referenceTime, totalDays: days }
}

function isOnTrack(grams: number, goalGrams: number, settings: AppSettings) {
  const direction = settings.goal.direction
  if (direction === 'gain') return grams >= goalGrams
  if (direction === 'maintain') return Math.abs(grams - goalGrams) <= MAINTAIN_TOLERANCE_GRAMS
  if (direction === 'lose') return grams <= goalGrams
  // Legacy date-to-date goal: on track when on the target side of the line.
  return settings.goal.endGrams >= settings.goal.startGrams ? grams >= goalGrams : grams <= goalGrams
}

/** Consecutive days with at least one entry, ending today (or yesterday if today is still empty). */
export function calculateStreak(messages: Message[], dayStart: string, referenceTime: number) {
  const days = new Set(messages.map((message) => getDayStart(message.timestamp, dayStart)))
  let cursor = getDayStart(referenceTime, dayStart)
  if (!days.has(cursor)) cursor = shiftDays(cursor, -1)
  let streak = 0
  while (days.has(cursor)) {
    streak += 1
    cursor = shiftDays(cursor, -1)
  }
  return streak
}

export function calculatePeriodStats(input: {
  messages: Message[]
  measurements: Measurement[]
  sleep: SleepSession[]
  tags: Tag[]
  settings: AppSettings
  period: StatsPeriod
  referenceTime?: number
}): PeriodStats {
  const { messages, measurements, sleep, tags, settings, period } = input
  const referenceTime = input.referenceTime ?? Date.now()
  const { dayStart } = settings
  const { from, to, totalDays } = getPeriodRange(
    period,
    [...messages.map((message) => message.timestamp), ...measurements.map((measurement) => measurement.timestamp)],
    dayStart,
    referenceTime,
  )
  const inRange = (timestamp: number) => timestamp >= from && timestamp <= to

  const periodMeasurements = measurements.filter((measurement) => inRange(measurement.timestamp))
  const daily = groupDailyWeights(periodMeasurements, dayStart)
  const morningPoints = daily.map((day) => ({ day: day.day, grams: day.first, timestamp: day.firstAt }))
  const extreme = (pick: (a: Measurement, b: Measurement) => boolean) => periodMeasurements.length
    ? periodMeasurements.reduce((best, item) => pick(item, best) ? item : best)
    : null
  const minMeasurement = extreme((a, b) => a.grams < b.grams)
  const maxMeasurement = extreme((a, b) => a.grams > b.grams)
  const multiDays = daily.filter((day) => day.count > 1)
  const start = morningPoints[0] ?? null
  const end = morningPoints.at(-1) ?? null

  let goal: PeriodStats['goal'] = null
  if (settings.goal.enabled && settings.goal.endGrams > 0) {
    let evaluatedDays = 0
    let onTrackDays = 0
    for (const point of morningPoints) {
      const goalGrams = getGoalGrams(new Date(point.day), settings)
      if (goalGrams === null) continue
      evaluatedDays += 1
      if (isOnTrack(point.grams, goalGrams, settings)) onTrackDays += 1
    }
    if (evaluatedDays) goal = { evaluatedDays, onTrackDays }
  }

  const nights = sleep
    .filter((session) => session.endAt !== undefined && inRange(session.endAt))
    .map((session) => Math.round(Math.max(0, session.endAt! - session.startAt) / 60000))

  const periodMessages = messages.filter((message) => inRange(message.timestamp))
  const byKind: Record<EntryKind, number> = { weight: 0, food: 0, drink: 0, sleep: 0, note: 0 }
  const tagCounts = new Map<string, number>()
  for (const message of periodMessages) {
    byKind[message.kind] += 1
    for (const tagId of new Set(message.tagIds)) tagCounts.set(tagId, (tagCounts.get(tagId) ?? 0) + 1)
  }
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]))
  const topTags = [...tagCounts.entries()]
    .flatMap(([id, count]) => {
      const tag = tagsById.get(id)
      return tag ? [{ tag, count }] : []
    })
    .sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name))
    .slice(0, 5)

  return {
    from,
    to,
    totalDays,
    weight: {
      measuredDays: daily.length,
      start: start && { grams: start.grams, timestamp: start.timestamp },
      end: end && { grams: end.grams, timestamp: end.timestamp },
      change: start && end && daily.length > 1 ? end.grams - start.grams : null,
      trendPerWeek: weeklyTrend(morningPoints),
      averageMorning: morningPoints.length
        ? Math.round(morningPoints.reduce((sum, point) => sum + point.grams, 0) / morningPoints.length)
        : null,
      min: minMeasurement && { grams: minMeasurement.grams, timestamp: minMeasurement.timestamp },
      max: maxMeasurement && { grams: maxMeasurement.grams, timestamp: maxMeasurement.timestamp },
      averageDailyRange: multiDays.length
        ? Math.round(multiDays.reduce((sum, day) => sum + day.max - day.min, 0) / multiDays.length)
        : null,
    },
    goal,
    sleep: {
      nights: nights.length,
      averageMinutes: nights.length ? Math.round(nights.reduce((sum, value) => sum + value, 0) / nights.length) : null,
      shortestMinutes: nights.length ? Math.min(...nights) : null,
      longestMinutes: nights.length ? Math.max(...nights) : null,
    },
    activity: {
      entries: periodMessages.length,
      activeDays: new Set(periodMessages.map((message) => getDayStart(message.timestamp, dayStart))).size,
      streak: calculateStreak(messages, dayStart, referenceTime),
      byKind,
    },
    topTags,
  }
}
