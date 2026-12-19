import { dayKey, daysBefore } from './period'
import type { DiaryEntry, Tag, TaskSchedule } from './types'

const noon = (day: string) => new Date(`${day}T12:00:00`)
/** Day 31 in a shorter month (and Feb 29 in an ordinary year) means its last day. */
const dateIn = (year: number, month: number, day: number) =>
  dayKey(new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate())))

/** The latest day, up to and including `day`, on which the task comes up; null if it has not come up yet. */
export function lastOccurrence(schedule: TaskSchedule, day: string): string | null {
  const date = noon(day)
  const year = date.getFullYear()
  const month = date.getMonth()
  switch (schedule.kind) {
    case 'daily': return day
    case 'weekly': return daysBefore(date, (date.getDay() - schedule.weekday + 7) % 7)
    case 'monthly': {
      const current = dateIn(year, month, schedule.day)
      return current <= day ? current : dateIn(month ? year : year - 1, (month + 11) % 12, schedule.day)
    }
    case 'yearly': {
      const current = dateIn(year, schedule.month, schedule.day)
      return current <= day ? current : dateIn(year - 1, schedule.month, schedule.day)
    }
    case 'once': return schedule.date <= day ? schedule.date : null
  }
}

/** The first day after `day` on which the task comes up again. */
export function nextOccurrence(schedule: TaskSchedule, day: string): string | null {
  if (schedule.kind === 'once') return schedule.date > day ? schedule.date : null
  for (let ahead = 1; ahead <= 366; ahead += 1) {
    const next = daysBefore(noon(day), -ahead)
    if (lastOccurrence(schedule, next) === next) return next
  }
  return null
}

/**
 * A task waits in the field from the day it comes up until it is added to the
 * diary, and then stays away until it comes up again.
 */
export function isDue({ id, task }: Tag, entries: DiaryEntry[], day: string) {
  const occurrence = task && lastOccurrence(task.schedule, day)
  if (!task || !occurrence || (task.schedule.kind !== 'once' && occurrence < task.since)) return false
  return !entries.some((entry) => entry.id >= occurrence && entry.tasks?.some((done) => done.id === id)
    && lastOccurrence(task.schedule, entry.id) === occurrence)
}
