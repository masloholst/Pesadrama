import { describe, expect, it } from 'vitest'
import { anchorGoal, calculateSummary, getDayStart, getGoalGrams, getSleepAction, inferEntry, parseWeight } from '../src/logic'
import { measurementsFromMessages, parseBackup } from '../src/backup'
import type { AppSettings, Message, Measurement, SleepSession, Tag } from '../src/types'

const tags: Tag[] = [
  { id: 'coffee', name: 'Кофе', color: '#eee', category: 'drink', usageCount: 0 },
  { id: 'nuggets', name: 'Наггетсы', color: '#eee', category: 'food', usageCount: 0 },
]

describe('journal parsing', () => {
  it.each([['57.10', 57100], ['57,10 кг', 57100], ['56.85kg', 56850], ['125 lb', 56699], ['125lb', 56699], ['56.', 56000]])('parses %s to grams', (input, grams) => {
    expect(parseWeight(input)).toBe(grams)
  })

  it('does not mistake food quantities for weight and recognizes mixed tags', () => {
    expect(parseWeight('2 порции наггетсов')).toBeNull()
    expect(inferEntry('Выпила кофе и съела наггетсы', tags)).toEqual({ kind: 'drink', tagIds: ['coffee', 'nuggets'] })
  })

  it('recognizes localized sleep actions', () => {
    expect(getSleepAction('Went to sleep')).toBe('start')
    expect(getSleepAction('Me desperté')).toBe('end')
  })
})

describe('daily summary and goal', () => {
  it('groups entries using the configured day boundary and calculates extrema', () => {
    const now = new Date(2026, 11, 16, 9).getTime()
    const messages: Message[] = [
      { id: 'a', text: '57.1', kind: 'weight', timestamp: now, tagIds: [], createdAt: now, updatedAt: now },
      { id: 'b', text: '56.8', kind: 'weight', timestamp: now + 1000, tagIds: [], createdAt: now, updatedAt: now },
    ]
    const measurements: Measurement[] = [
      { id: 'a', messageId: 'a', grams: 57100, timestamp: now },
      { id: 'b', messageId: 'b', grams: 56800, timestamp: now + 1000 },
    ]
    const summary = calculateSummary(messages, measurements, [], '06:00', now)
    expect(summary.first).toBe(57100)
    expect(summary.last).toBe(56800)
    expect(summary.min).toBe(56800)
    expect(summary.max).toBe(57100)
    expect(summary.range).toBe(300)
    expect(getDayStart(new Date(2026, 11, 16, 5).getTime(), '06:00')).toBe(new Date(2026, 11, 15, 6).getTime())
  })

  it('attributes an overnight sleep period to the day it ends', () => {
    const end = new Date(2026, 11, 17, 7).getTime()
    const sleep: SleepSession[] = [{ id: 's1', startAt: new Date(2026, 11, 16, 23).getTime(), endAt: end, startMessageId: 'start', endMessageId: 'end' }]
    const summary = calculateSummary([], [], sleep, '06:00', end)
    expect(summary.sleepMinutes).toBe(480)
  })

  it('interpolates a date-bounded target without continuing beyond its end', () => {
    const settings: AppSettings = {
      language: 'en', theme: 'light', dayStart: '00:00', unit: 'kg', onboardingComplete: true,
      goal: { enabled: true, visible: true, startDate: '2026-12-01', endDate: '2026-12-11', startGrams: 60000, endGrams: 59000, paused: false },
    }
    expect(getGoalGrams(new Date(2026, 11, 6), settings)).toBe(59500)
    expect(getGoalGrams(new Date(2026, 11, 12), settings)).toBeNull()
  })

  it.each([
    ['lose' as const, 59900],
    ['gain' as const, 60100],
  ])('moves the daily target by 50 grams in %s mode', (direction, expected) => {
    const settings: AppSettings = {
      language: 'en', theme: 'dark', dayStart: '00:00', unit: 'kg', onboardingComplete: true,
      goal: {
        enabled: true, visible: true, startDate: '2026-12-01', endDate: '', startGrams: 60000,
        endGrams: direction === 'lose' ? 50000 : 70000, paused: false, direction, dailyStepGrams: 50,
      },
    }
    expect(getGoalGrams(new Date(2026, 11, 3), settings)).toBe(expected)
  })

  it('starts from the weight set today and moves by the step every following day', () => {
    const base = { enabled: true, visible: true, startDate: '', endDate: '', startGrams: 0, endGrams: 0, paused: false, dailyStepGrams: 50 }
    const on = (day: number, direction: 'lose' | 'gain' | 'maintain') => getGoalGrams(new Date(2026, 11, day, 9), {
      language: 'en', theme: 'dark', dayStart: '00:00', unit: 'kg', onboardingComplete: true,
      goal: anchorGoal({ ...base, direction }, 56750, '2026-12-18'),
    })
    expect([18, 19, 20, 28].map((day) => on(day, 'lose'))).toEqual([56750, 56700, 56650, 56250])
    expect([18, 19].map((day) => on(day, 'gain'))).toEqual([56750, 56800])
    expect([18, 28].map((day) => on(day, 'maintain'))).toEqual([56750, 56750])
  })

  it('clamps a daily target at the goal weight and maintains a fixed target', () => {
    const settings: AppSettings = {
      language: 'en', theme: 'dark', dayStart: '00:00', unit: 'kg', onboardingComplete: true,
      goal: {
        enabled: true, visible: true, startDate: '2026-12-01', endDate: '', startGrams: 60000,
        endGrams: 59800, paused: false, direction: 'lose', dailyStepGrams: 50,
      },
    }
    expect(getGoalGrams(new Date(2026, 11, 20), settings)).toBe(59800)
    expect(getGoalGrams(new Date(2026, 11, 3), {
      ...settings,
      goal: { ...settings.goal, direction: 'maintain' },
    })).toBe(59800)
  })

  it('validates versioned backups and restores measurement values from original messages', () => {
    const message: Message = { id: 'm1', text: '56,85 кг', kind: 'weight', timestamp: 100, tagIds: [], createdAt: 100, updatedAt: 100 }
    const parsed = parseBackup(JSON.stringify({ version: 1, messages: [message] }))
    expect(measurementsFromMessages(parsed.messages)).toEqual([{ id: 'm1', messageId: 'm1', grams: 56850, timestamp: 100 }])
    expect(() => parseBackup(JSON.stringify({ version: 2, messages: [] }))).toThrow('Unsupported or invalid backup format')
  })
})
