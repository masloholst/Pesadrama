import { dayKey, daysBefore } from './period'
import type { DiaryEntry, Tag, TaskSchedule } from './types'

const noon = (day: string) => new Date(`${day}T12:00:00`)
export const COURSE_DAYS = 365
export const MAX_DOSES = 6
const daysBetween = (from: string, to: string) => Math.round((noon(to).getTime() - noon(from).getTime()) / 86400000)
/** The last day of a course. */
export const courseEnd = ({ start, days }: { start: string; days: number }) => daysBefore(noon(start), 1 - days)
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
    case 'course': {
      if (day < schedule.start) return null
      const passed = Math.min(daysBetween(schedule.start, day), schedule.days - 1)
      return daysBefore(noon(schedule.start), -(passed - passed % schedule.every))
    }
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
 * The day after the last one on which the task that came up on `occurrence` can be done. A task on a date and a dose of medicine have only that day.
 */
function windowEnd({ schedule }: NonNullable<Tag['task']>, occurrence: string) {
  if (schedule.kind === 'once' || schedule.kind === 'course') return daysBefore(noon(occurrence), -1)
  return nextOccurrence(schedule, occurrence)
}

const doneIn = (id: string, entries: DiaryEntry[], from: string, end: string | null) =>
  entries.some((entry) => entry.id >= from && (end === null || entry.id < end) && entry.tasks?.some((done) => done.id === id))

/**
 * A task waits in the field from the day it comes up until it is added to the
 * diary, and then stays away until it comes up again. Once its time is over, it is missed instead.
 */
export function isDue({ id, task }: Tag, entries: DiaryEntry[], day: string) {
  const occurrence = task && lastOccurrence(task.schedule, day)
  if (!task || !occurrence || (task.schedule.kind !== 'once' && occurrence < task.since)) return false
  const end = windowEnd(task, occurrence)
  if (end !== null && end <= day) return false
  return !entries.some((entry) => entry.id >= occurrence && entry.tasks?.some((done) => done.id === id)
    && lastOccurrence(task.schedule, entry.id) === occurrence)
}

/** The task came up on `day`, its time is over by `today`, and it was not done. */
export function isMissed({ id, task }: Tag, entries: DiaryEntry[], day: string, today: string) {
  if (!task || lastOccurrence(task.schedule, day) !== day || (task.schedule.kind !== 'once' && day < task.since)) return false
  const end = windowEnd(task, day)
  return end !== null && end <= today && !doneIn(id, entries, day, end)
}

/** Hours between doses, so that they spread over the day: 12 for two, 6 for four. */
export const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12]
export const defaultHours = (perDay: number) => [...HOUR_STEPS].reverse().find((hours) => hours * perDay <= 24) ?? 1

/** The clock time of each dose, HH:MM; empty for a course set without a time. */
export function doseTimes({ perDay, time, hours }: { perDay: number; time?: string; hours?: number }) {
  if (!time) return []
  const first = Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const step = (hours ?? defaultHours(perDay)) * 60
  return Array.from({ length: perDay }, (_, index) => {
    const minutes = (first + index * step) % (24 * 60)
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  })
}

/** A medicine taken several times a day is one task per dose: "Ibuprofen 1/2 · 09:00", "Ibuprofen 2/2 · 21:00". */
export function doses(tag: Tag): Tag[] {
  const schedule = tag.task?.schedule
  if (schedule?.kind !== 'course') return [tag]
  const times = doseTimes(schedule)
  const count = schedule.perDay
  const name = (index: number) => [tag.name + (count > 1 ? ` ${index + 1}/${count}` : ''), times[index]].filter(Boolean).join(' · ')
  if (count <= 1) return [{ ...tag, name: name(0) }]
  return Array.from({ length: count }, (_, index) => ({ ...tag, id: `${tag.id}#${index + 1}`, name: name(index) }))
}
