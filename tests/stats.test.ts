import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/database'
import { calculatePeriodStats, calculateStreak, getPeriodRange, groupDailyWeights, weeklyTrend } from '../src/stats'
import type { AppSettings, EntryKind, Measurement, Message, SleepSession, Tag } from '../src/types'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

function message(id: string, timestamp: number, kind: EntryKind = 'note', tagIds: string[] = []): Message {
  return { id, text: id, kind, timestamp, tagIds, createdAt: timestamp, updatedAt: timestamp }
}

function measurement(id: string, timestamp: number, grams: number): Measurement {
  return { id, messageId: id, grams, timestamp }
}

const settings: AppSettings = { ...DEFAULT_SETTINGS, goal: { ...DEFAULT_SETTINGS.goal, enabled: false } }

describe('period helpers', () => {
  it('groups measurements per configured day and keeps the earliest as morning weight', () => {
    const daily = groupDailyWeights([
      measurement('b', at(10, 21), 57500),
      measurement('a', at(10, 7), 57000),
      measurement('c', at(11, 3), 56800), // before 06:00 → still December 10
    ], '06:00')
    expect(daily).toHaveLength(1)
    expect(daily[0]).toMatchObject({ first: 57000, firstAt: at(10, 7), last: 56800, min: 56800, max: 57500, count: 3 })
  })

  it('computes a weekly linear trend', () => {
    const day = (n: number) => new Date(2026, 11, n).getTime()
    expect(weeklyTrend([{ day: day(1), grams: 60000 }, { day: day(2), grams: 59900 }, { day: day(3), grams: 59800 }])).toBe(-700)
    expect(weeklyTrend([{ day: day(1), grams: 60000 }])).toBeNull()
  })

  it('builds calendar ranges including today', () => {
    const range = getPeriodRange('7', [], '00:00', at(17, 12))
    expect(range.from).toBe(new Date(2026, 11, 11).getTime())
    expect(range.totalDays).toBe(7)
    const all = getPeriodRange('all', [at(1, 9)], '00:00', at(17, 12))
    expect(all.totalDays).toBe(17)
  })

  it('counts a streak ending today or yesterday', () => {
    const messages = [message('a', at(14, 9)), message('b', at(15, 9)), message('c', at(16, 9))]
    expect(calculateStreak(messages, '00:00', at(17, 8))).toBe(3)
    expect(calculateStreak([...messages, message('d', at(17, 7))], '00:00', at(17, 8))).toBe(4)
    expect(calculateStreak(messages, '00:00', at(19, 8))).toBe(0)
  })
})

describe('calculatePeriodStats', () => {
  const tags: Tag[] = [
    { id: 'coffee', name: 'Coffee', color: '#eee', category: 'drink', usageCount: 0 },
    { id: 'sleep', name: 'Sleep', color: '#eee', category: 'sleep', usageCount: 0 },
  ]
  const measurements = [
    measurement('w1', at(12, 7), 60000),
    measurement('w1b', at(12, 22), 60800),
    measurement('w2', at(14, 7), 59600),
    measurement('w3', at(16, 7), 59200),
    measurement('old', at(1, 7), 62000), // outside the week
  ]
  const messages = [
    ...measurements.map((item) => message(item.id, item.timestamp, 'weight')),
    message('c1', at(12, 9), 'drink', ['coffee']),
    message('c2', at(16, 9), 'drink', ['coffee']),
    message('s1', at(15, 23), 'sleep', ['sleep']),
    message('n1', at(17, 10), 'note'),
  ]
  const sleep: SleepSession[] = [
    { id: 's1', startAt: at(15, 23), endAt: at(16, 7), startMessageId: 's1', endMessageId: 's1e' },
    { id: 's2', startAt: at(16, 23), endAt: at(17, 6), startMessageId: 's2', endMessageId: 's2e' },
    { id: 's3', startAt: at(17, 23), startMessageId: 's3' }, // unfinished
  ]

  it('aggregates weight, sleep, activity and tags for a week', () => {
    const stats = calculatePeriodStats({ messages, measurements, sleep, tags, settings, period: '7', referenceTime: at(17, 12) })
    expect(stats.totalDays).toBe(7)
    expect(stats.weight.measuredDays).toBe(3)
    expect(stats.weight.start).toEqual({ grams: 60000, timestamp: at(12, 7) })
    expect(stats.weight.end).toEqual({ grams: 59200, timestamp: at(16, 7) })
    expect(stats.weight.change).toBe(-800)
    expect(stats.weight.trendPerWeek).toBe(-1400)
    expect(stats.weight.averageMorning).toBe(59600)
    expect(stats.weight.min).toEqual({ grams: 59200, timestamp: at(16, 7) })
    expect(stats.weight.max).toEqual({ grams: 60800, timestamp: at(12, 22) })
    expect(stats.weight.averageDailyRange).toBe(800)
    expect(stats.sleep).toEqual({ nights: 2, averageMinutes: 450, shortestMinutes: 420, longestMinutes: 480 })
    expect(stats.activity.entries).toBe(8)
    expect(stats.activity.activeDays).toBe(5)
    expect(stats.activity.byKind).toEqual({ weight: 4, food: 0, drink: 2, sleep: 1, note: 1 })
    expect(stats.topTags.map(({ tag, count }) => [tag.id, count])).toEqual([['coffee', 2], ['sleep', 1]])
    expect(stats.goal).toBeNull()
  })

  it('evaluates goal adherence on morning weights', () => {
    const goalSettings: AppSettings = {
      ...settings,
      goal: { ...settings.goal, enabled: true, direction: 'lose', startDate: '2026-12-12', startGrams: 60000, endGrams: 55000, dailyStepGrams: 200 },
    }
    // Goal: Dec 12 → 60000, Dec 14 → 59600, Dec 16 → 59200. All three morning weights are on track.
    const stats = calculatePeriodStats({ messages, measurements, sleep, tags, settings: goalSettings, period: '7', referenceTime: at(17, 12) })
    expect(stats.goal).toEqual({ evaluatedDays: 3, onTrackDays: 3 })
    const strict = calculatePeriodStats({
      messages, measurements, sleep, tags, period: '7', referenceTime: at(17, 12),
      settings: { ...goalSettings, goal: { ...goalSettings.goal, dailyStepGrams: 300 } },
    })
    expect(strict.goal).toEqual({ evaluatedDays: 3, onTrackDays: 1 })
  })

  it('returns empty values when there is no data', () => {
    const stats = calculatePeriodStats({ messages: [], measurements: [], sleep: [], tags, settings, period: 'all', referenceTime: at(17, 12) })
    expect(stats.totalDays).toBe(1)
    expect(stats.weight).toMatchObject({ measuredDays: 0, start: null, change: null, trendPerWeek: null, averageMorning: null, min: null })
    expect(stats.sleep.averageMinutes).toBeNull()
    expect(stats.activity.streak).toBe(0)
    expect(stats.topTags).toEqual([])
  })
})
