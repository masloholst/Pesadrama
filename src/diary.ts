import { daysBefore, periodBounds, RECENT_DAYS, type Period } from './period'
import type { DiaryEntry, DiaryYears } from './types'

export const DIARY_LINES = 5

/** Always five lines, whatever was stored. */
export const diaryLines = (entry?: DiaryEntry) => Array.from({ length: DIARY_LINES }, (_, index) => entry?.lines[index] ?? '')

export const isEmptyDiary = (entry: DiaryEntry) => entry.lines.every((line) => !line.trim()) && !entry.tasks?.length && !entry.flow?.length

/** Every day with something written, newest first. */
export const filledDiary = (entries: DiaryEntry[]) =>
  entries.filter((entry) => !isEmptyDiary(entry)).sort((a, b) => b.id.localeCompare(a.id))

/** Years before the current one that have entries, newest first. */
export const pastDiaryYears = (entries: DiaryEntry[], today: Date) =>
  [...new Set(filledDiary(entries).map((entry) => Number(entry.id.slice(0, 4))))].filter((year) => year < today.getFullYear())

export const isYearOpen = (open: DiaryYears, year: number) => open === 'all' || open.includes(year)

/** Filled entries grouped by month and day (MM-DD), newest year first. */
export function groupByDate(entries: DiaryEntry[]) {
  const groups = new Map<string, DiaryEntry[]>()
  for (const entry of filledDiary(entries)) {
    const date = entry.id.slice(5)
    groups.set(date, [...groups.get(date) ?? [], entry])
  }
  return groups
}

/** Longer periods would be mostly empty lines, so they list only the filled days. */
const MAX_EMPTY_RANGE = 31

/** Days to show, oldest first: the last seven days and short chosen periods in full, otherwise only filled days. */
export function diaryDays(entries: DiaryEntry[], today: Date, period: Period) {
  const { from, to } = periodBounds(period, today)
  const days = new Set(filledDiary(entries).map((entry) => entry.id))
  for (let index = 0; index < RECENT_DAYS; index += 1) days.add(daysBefore(today, index))
  if (period.kind === 'custom') {
    const start = new Date(`${from}T12:00:00`)
    const chosen = Array.from({ length: MAX_EMPTY_RANGE }, (_, index) => daysBefore(start, -index))
    if (to <= chosen[chosen.length - 1]) chosen.forEach((day) => days.add(day))
  }
  return [...days].filter((day) => day >= from && day <= to).sort()
}

/** The tag with the separators it needs between the text before and after the cursor. */
export function tagInsertion(before: string, after: string, name: string) {
  const lead = !before || /\s$/.test(before) ? '' : /[\p{L}\p{N}]$/u.test(before) ? ', ' : ' '
  return lead + name + (after && !/^[\s,.!?;:]/.test(after) ? ' ' : '')
}
