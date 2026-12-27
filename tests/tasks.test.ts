import { expect, it } from 'vitest'
import { defaultHours, doseTimes, doses, isDue, isMissed, lastOccurrence, nextOccurrence } from '../src/tasks'
import { isValidDiaryEntry, isValidSettings, isValidTag } from '../src/backup'
import { filledDiary } from '../src/diary'
import { dropOrder, flowOn, occursOn } from '../src/flow'
import { isOpenCall, openCallOn } from '../src/openCalls'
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
  // Also when it was made after its date.
  const late = task({ kind: 'once', date: '2026-12-10' }, '2026-12-19')
  expect(isDue(late, [], '2026-12-23')).toBe(false)
  expect(isMissed(late, [], '2026-12-10', '2026-12-23')).toBe(true)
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

it('gives every dose of a course its own task, from the day it was set', () => {
  const course = task({ kind: 'course', start: '2026-12-20', days: 5, every: 2, perDay: 2 }, '2026-12-23')
  const [first, second] = doses(course)
  expect([first.id, second.name]).toEqual(['t#1', 'Task 2/2'])
  expect(lastOccurrence(course.task!.schedule, '2026-12-23')).toBe('2026-12-22')
  expect(lastOccurrence(course.task!.schedule, '2027-01-10')).toBe('2026-12-24')
  expect(nextOccurrence(course.task!.schedule, '2026-12-23')).toBe('2026-12-24')
  expect(nextOccurrence(course.task!.schedule, '2026-12-24')).toBeNull()
  // Days 20 and 22 were before the course was set: neither shown nor missed.
  expect(isDue(first, [], '2026-12-23')).toBe(false)
  expect(isMissed(first, [], '2026-12-22', '2026-12-23')).toBe(false)
  expect(isDue(first, [], '2026-12-24')).toBe(true)
  const took = { id: '2026-12-24', lines: ['', '', '', '', ''], tasks: [{ id: 't#1', name: 'Task 1/2' }] }
  expect(isDue(first, [took], '2026-12-24')).toBe(false)
  expect(isDue(second, [took], '2026-12-24')).toBe(true)
  expect(isMissed(second, [took], '2026-12-24', '2026-12-25')).toBe(true)
  expect(isMissed(first, [took], '2026-12-24', '2026-12-25')).toBe(false)
  expect(isValidTag(course)).toBe(true)
  expect(isValidTag(task({ kind: 'course', start: '2026-12-20', days: 0, every: 1, perDay: 1 }))).toBe(false)
})

it('spreads the doses over the day from the first time', () => {
  expect([1, 2, 3, 4, 5, 6].map(defaultHours)).toEqual([12, 12, 8, 6, 4, 4])
  expect(doseTimes({ perDay: 2, time: '21:30' })).toEqual(['21:30', '09:30'])
  expect(doseTimes({ perDay: 4, time: '08:00', hours: 6 })).toEqual(['08:00', '14:00', '20:00', '02:00'])
  expect(doseTimes({ perDay: 2 })).toEqual([])
  const course = task({ kind: 'course', start: '2026-12-23', days: 3, every: 1, perDay: 2, time: '09:00', hours: 12 })
  expect(doses(course).map((dose) => dose.name)).toEqual(['Task 1/2 · 09:00', 'Task 2/2 · 21:00'])
  expect(doses(task({ kind: 'course', start: '2026-12-23', days: 3, every: 1, perDay: 1, time: '09:00' }))[0]).toMatchObject({ id: 't', name: 'Task · 09:00' })
  expect(isValidTag(course)).toBe(true)
  expect(isValidTag(task({ kind: 'course', start: '2026-12-23', days: 3, every: 1, perDay: 2, time: '25:00' }))).toBe(false)
})

it('keeps a day that has only small things', () => {
  const day: DiaryEntry = { id: '2026-12-27', lines: ['', '', '', '', ''], flow: [{ id: 'f', name: 'Do 1', done: true }, { id: 'g', name: 'Do 2', done: false }] }
  expect(filledDiary([day])).toHaveLength(1)
  expect(isValidDiaryEntry(day)).toBe(true)
  expect(isValidDiaryEntry({ ...day, flow: [1] })).toBe(false)
  expect(isValidDiaryEntry({ ...day, flow: [{ id: 'f', name: 'Do 1', done: 'yes' }] })).toBe(false)
})

it('checks the every-day things of the Flow', () => {
  const settings = { language: 'en', theme: 'dark', unit: 'kg', dayStart: '00:00', onboardingComplete: true, goal: { enabled: false, startGrams: 0, endGrams: 0 } }
  expect(isValidSettings({ ...settings, flowDaily: [{ id: 'f', name: 'Do', since: '2026-12-27' }] })).toBe(true)
  expect(isValidSettings({ ...settings, flowDaily: [{ id: 'f', name: 'Do' }] })).toBe(false)
})

it('puts the things of the Flow on their days in their order', () => {
  const weekly = { id: 'w', name: 'Weekly', since: '2026-12-01', schedule: { kind: 'weekly', weekday: 0 } as TaskSchedule }
  const everyDay = { id: 'd', name: 'Daily', since: '2026-12-27' }
  expect(occursOn(weekly, '2026-12-27')).toBe(true)
  expect(occursOn(weekly, '2026-12-28')).toBe(false)
  expect(occursOn(everyDay, '2026-12-26')).toBe(false)
  expect(occursOn({ id: 'o', name: 'Once', since: '2026-12-30', schedule: { kind: 'once', date: '2026-12-20' } }, '2026-12-20')).toBe(true)
  const entry: DiaryEntry = { id: '2026-12-27', lines: [], flow: [{ id: 'a', name: 'A', done: false }, { id: 'd', name: 'Daily', done: true }], flowOrder: ['w', 'a'] }
  expect(flowOn('2026-12-27', entry, [weekly, everyDay]).map((thing) => [thing.id, thing.done])).toEqual([['w', false], ['a', false], ['d', true]])
  expect(dropOrder(['a', 'b', 'c'], 'c', 'a', null)).toEqual(['c', 'a', 'b'])
  expect(dropOrder(['a', 'b', 'c'], 'a', null, 'b')).toEqual(['b', 'a', 'c'])
  expect(dropOrder(['a', 'b', 'c'], 'a', null, null)).toEqual(['b', 'c', 'a'])
})

it('reads only well-formed open calls', () => {
  const call = { date: '2026-12-28', title: 'Painting prize', url: 'https://example.org/call', deadline: '2027-02-01' }
  expect(isOpenCall(call)).toBe(true)
  expect(isOpenCall({ ...call, url: 'javascript:alert(1)' })).toBe(false)
  expect(isOpenCall({ ...call, date: '28.12.2026' })).toBe(false)
  expect(isOpenCall({ ...call, fee: 5 })).toBe(false)
})

it('shows the latest call of the day that was not replaced', () => {
  const old = { date: '2026-12-27', title: 'Old', url: 'https://a.example', replaced: true }
  const next = { date: '2026-12-27', title: 'New', url: 'https://b.example' }
  expect(isOpenCall(old)).toBe(true)
  expect(isOpenCall({ ...next, replaced: 'yes' })).toBe(false)
  expect(openCallOn([old, next], '2026-12-27')?.title).toBe('New')
  expect(openCallOn([old], '2026-12-27')).toBeUndefined()
})
