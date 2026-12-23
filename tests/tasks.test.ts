import { expect, it } from 'vitest'
import { isDue, isMissed, lastOccurrence, nextOccurrence } from '../src/tasks'
import { isValidDiaryEntry, isValidTag } from '../src/backup'
import { filledDiary } from '../src/diary'
import type { DiaryEntry, Tag, TaskSchedule } from '../src/types'

const task = (schedule: TaskSchedule, since = '2026-01-01'): Tag => ({ id: 't', name: 'Task', color: '#fff', category: 'task', usageCount: 0, task: { schedule, since } })
const done = (day: string): DiaryEntry => ({ id: day, lines: ['', '', '', '', ''], tasks: [{ id: 't', name: 'Task' }] })

it('finds the dates of a schedule', () => {
  // 2026-12-19 is a Saturday.
  expect(lastOccurrence({ kind: 'weekly', weekday: 1 }, '2026-12-19')).toBe('2026-12-14')
  expect(lastOccurrence({ kind: 'weekly', weekday: 6 }, '2026-12-19')).toBe('2026-12-19')
  expect(lastOccurrence({ kind: 'monthly', day: 1 }, '2026-12-19')).toBe('2026-12-01')
  expect(lastOccurrence({ kind: 'monthly', day: 31 }, '2027-01-05')).toBe('2026-12-31')
  expect(lastOccurrence({ kind: 'monthly', day: 31 }, '2027-03-01')).toBe('2027-02-28')
  expect(lastOccurrence({ kind: 'yearly', month: 1, day: 29 }, '2027-03-01')).toBe('2027-02-28')
  expect(lastOccurrence({ kind: 'yearly', month: 11, day: 25 }, '2026-12-19')).toBe('2025-12-25')
  expect(lastOccurrence({ kind: 'once', date: '2026-12-25' }, '2026-12-19')).toBeNull()
  expect(nextOccurrence({ kind: 'daily' }, '2026-12-31')).toBe('2027-01-01')
  expect(nextOccurrence({ kind: 'weekly', weekday: 6 }, '2026-12-19')).toBe('2026-12-26')
  expect(nextOccurrence({ kind: 'monthly', day: 1 }, '2026-12-19')).toBe('2027-01-01')
  expect(nextOccurrence({ kind: 'yearly', month: 11, day: 19 }, '2026-12-19')).toBe('2027-12-19')
  expect(nextOccurrence({ kind: 'once', date: '2028-12-25' }, '2026-12-19')).toBe('2028-12-25')
})

it('brings a daily task back every day', () => {
  const daily = task({ kind: 'daily' })
  expect(isDue(daily, [], '2026-12-19')).toBe(true)
  expect(isDue(daily, [done('2026-12-19')], '2026-12-19')).toBe(false)
  expect(isDue(daily, [done('2026-12-19')], '2026-12-20')).toBe(true)
})

it('keeps a task away until its next date once it is done', () => {
  const monthly = task({ kind: 'monthly', day: 1 })
  expect(isDue(monthly, [], '2026-12-19')).toBe(true)
  expect(isDue(monthly, [done('2026-12-05')], '2026-12-19')).toBe(false)
  expect(isDue(monthly, [done('2026-11-30')], '2026-12-19')).toBe(true)
  expect(isDue(monthly, [done('2026-12-05')], '2027-01-01')).toBe(true)
  const once = task({ kind: 'once', date: '2026-12-25' })
  expect(isDue(once, [], '2026-12-24')).toBe(false)
  expect(isDue(once, [], '2026-12-25')).toBe(true)
  expect(isDue(once, [done('2026-12-25')], '2026-12-25')).toBe(false)
})

it('does not show dates from before the task was made', () => {
  const monthly = task({ kind: 'monthly', day: 1 }, '2026-12-19')
  expect(isDue(monthly, [], '2026-12-19')).toBe(false)
  expect(isDue(monthly, [], '2027-01-01')).toBe(true)
})

it('keeps a day that has only tasks and checks stored tasks', () => {
  expect(filledDiary([done('2026-12-19')])).toHaveLength(1)
  expect(isValidDiaryEntry(done('2026-12-19'))).toBe(true)
  expect(isValidDiaryEntry({ ...done('2026-12-19'), tasks: [null] })).toBe(false)
  expect(isValidTag(task({ kind: 'weekly', weekday: 3 }))).toBe(true)
  expect(isValidTag(task({ kind: 'weekly', weekday: 9 }))).toBe(false)
  expect(isValidTag({ ...task({ kind: 'daily' }), task: undefined })).toBe(false)
})

it('marks a task missed on its day once its time is over', () => {
  const once = task({ kind: 'once', date: '2026-12-19' })
  expect(isDue(once, [], '2026-12-19')).toBe(true)
  expect(isDue(once, [], '2026-12-20')).toBe(false)
  expect(isMissed(once, [], '2026-12-19', '2026-12-19')).toBe(false)
  expect(isMissed(once, [], '2026-12-19', '2026-12-20')).toBe(true)
  expect(isMissed(once, [], '2026-12-18', '2026-12-20')).toBe(false)
  expect(isMissed(once, [done('2026-12-19')], '2026-12-19', '2026-12-23')).toBe(false)
  // Made after its date: it waits in the field instead.
  const late = task({ kind: 'once', date: '2026-12-10' }, '2026-12-19')
  expect(isDue(late, [], '2026-12-23')).toBe(true)
  expect(isMissed(late, [], '2026-12-10', '2026-12-23')).toBe(false)
  const daily = task({ kind: 'daily' }, '2026-12-19')
  expect(isMissed(daily, [], '2026-12-19', '2026-12-20')).toBe(true)
  expect(isMissed(daily, [done('2026-12-19')], '2026-12-19', '2026-12-20')).toBe(false)
  expect(isMissed(daily, [], '2026-12-18', '2026-12-20')).toBe(false)
  // A weekly task can be done any day until it comes up again.
  const weekly = task({ kind: 'weekly', weekday: 1 }, '2026-12-01')
  expect(isMissed(weekly, [], '2026-12-14', '2026-12-20')).toBe(false)
  expect(isMissed(weekly, [], '2026-12-14', '2026-12-21')).toBe(true)
  expect(isMissed(weekly, [done('2026-12-17')], '2026-12-14', '2026-12-21')).toBe(false)
  expect(isMissed(weekly, [], '2026-12-15', '2026-12-21')).toBe(false)
})
