import type { DiaryEntry } from './types'

export const DIARY_LINES = 5
export const RECENT_DAYS = 7

const pad = (value: number) => String(value).padStart(2, '0')
export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** Always five lines, whatever was stored. */
export const diaryLines = (entry?: DiaryEntry) => Array.from({ length: DIARY_LINES }, (_, index) => entry?.lines[index] ?? '')

export const isEmptyDiary = (lines: string[]) => lines.every((line) => !line.trim())

/** Every day with something written, newest first. */
export const filledDiary = (entries: DiaryEntry[]) =>
  entries.filter((entry) => !isEmptyDiary(entry.lines)).sort((a, b) => b.id.localeCompare(a.id))

export type DiaryRange = { kind: 'week' | 'month' } | { kind: 'custom'; from: string; to: string }

/** Longer periods would be mostly empty lines, so they list only the filled days. */
const MAX_EMPTY_RANGE = 31

const daysBefore = (date: Date, days: number) => dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - days))

export function rangeBounds(range: DiaryRange, today: Date) {
  if (range.kind === 'custom') return range.from <= range.to ? { from: range.from, to: range.to } : { from: range.to, to: range.from }
  return { from: daysBefore(today, range.kind === 'week' ? RECENT_DAYS - 1 : 29), to: dayKey(today) }
}

/** Days to show, oldest first: the last seven days and short chosen periods in full, otherwise only filled days. */
export function diaryDays(entries: DiaryEntry[], today: Date, range: DiaryRange) {
  const { from, to } = rangeBounds(range, today)
  const days = new Set(filledDiary(entries).map((entry) => entry.id))
  for (let index = 0; index < RECENT_DAYS; index += 1) days.add(daysBefore(today, index))
  if (range.kind === 'custom') {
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
