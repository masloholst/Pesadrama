import { describe, expect, it } from 'vitest'
import { buildDailyReports, entriesSentence, signedGrams, weightAxis } from '../src/dailyReports'
import { buildReportSheet } from '../src/excelReport'
import { anchorGoal, getGoalGrams } from '../src/logic'
import type { AppSettings, EntryKind, Measurement, Message } from '../src/types'

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
const goal = { enabled: true, visible: true, startDate: '2026-12-17', startGrams: 56800, endDate: '', endGrams: 56800, paused: false, direction: 'lose' as const, dailyStepGrams: 50 }
const settings: AppSettings = { language: 'en', theme: 'dark', dayStart: '00:00', unit: 'kg', onboardingComplete: true, goal }
const weigh = (timestamp: number, grams: number): Measurement => ({ id: String(timestamp), messageId: String(timestamp), grams, timestamp })
const note = (timestamp: number, text: string, kind: EntryKind): Message => ({ id: text, text, kind, timestamp, tagIds: [], createdAt: 0, updatedAt: 0 })

const data = {
  measurements: [weigh(at(18, 9), 56300), weigh(at(17, 22), 56900), weigh(at(17, 8), 56950), weigh(at(17, 12), 57450), weigh(at(17, 15), 56650), weigh(at(1, 8), 58000)],
  messages: [note(at(17, 13), 'nuggets', 'note'), note(at(17, 9), 'Coffee', 'drink'), note(at(17, 23), 'Sleep', 'sleep'), note(at(16, 9), 'Pasta', 'food')],
  settings, now: at(18, 12),
}

describe('daily reports', () => {
  it('summarises each day, newest first', () => {
    const [today, yesterday, foodOnly, ...rest] = buildDailyReports({ ...data, period: 'week' })
    expect(today).toMatchObject({ goal: 56750, entries: [], weight: { first: 56300, last: 56300, change: 0, range: 0 } })
    expect(yesterday).toMatchObject({ goal: 56800, entries: ['Coffee', 'nuggets'], weight: { first: 56950, last: 56900, min: 56650, max: 57450, change: -50, range: 800 } })
    expect(foodOnly).toMatchObject({ day: at(16, 0), weight: null, goal: null, entries: ['Pasta'] })
    expect(rest).toEqual([])
  })

  it('limits the period by whole days', () => {
    const edge = { ...data, messages: [], measurements: [weigh(at(12, 0), 1), weigh(at(11, 23), 1)] }
    expect(buildDailyReports({ ...edge, period: 'week' }).map(({ day }) => day)).toEqual([at(12, 0)])
    expect(buildDailyReports({ ...data, period: 'month' })).toHaveLength(4)
  })

  it('formats text', () => {
    expect(entriesSentence(['coffee', 'Nuggets', 'BBQ', '2 cookies.'])).toBe('Coffee, nuggets, BBQ, 2 cookies.')
    expect([50, -50, 0].map(signedGrams)).toEqual(['+50 g', '−50 g', '0 g'])
  })

  it('fits the weight axis to the entered weights', () => {
    expect(weightAxis([56.3, 57.45])).toEqual({ min: 56.2, max: 57.6, step: 0.2 })
    expect(weightAxis([56.3])).toEqual({ min: 56.25, max: 56.35, step: 0.05 })
    expect(weightAxis([52, 60])).toEqual({ min: 52, max: 60, step: 1 })
  })

  it('writes one spreadsheet row per day with real numbers and dates', () => {
    const { data: rows } = buildReportSheet(buildDailyReports({ ...data, period: 'all' }), 'kg')
    expect(rows).toHaveLength(5)
    expect(rows[2].map((cell) => cell && (cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.value)))
      .toEqual(['2026-12-17', 56.95, 56.9, -50, 56.65, 57.45, 800, 56.8, 'Coffee, nuggets.'])
  })

  it('keeps the goals of past days when the goal changes', () => {
    const changed = { ...settings, goal: anchorGoal(goal, 56000, '2026-12-19') }
    expect([16, 17, 18, 19, 20].map((day) => getGoalGrams(new Date(2026, 11, day), changed))).toEqual([null, 56800, 56750, 56000, 55950])
    const sameDay = { ...settings, goal: anchorGoal(changed.goal, 55000, '2026-12-19') }
    expect([18, 19].map((day) => getGoalGrams(new Date(2026, 11, day), sameDay))).toEqual([56750, 55000])
  })
})
