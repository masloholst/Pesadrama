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

/** The last seven days, filled or not, and the older days that have something written; oldest first. */
export function diaryDays(entries: DiaryEntry[], today: Date) {
  const recent = Array.from({ length: RECENT_DAYS }, (_, index) =>
    dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - RECENT_DAYS + 1 + index)))
  const archive = filledDiary(entries).map((entry) => entry.id).filter((id) => id < recent[0]).reverse()
  return { recent, archive }
}

/** The tag with the separators it needs between the text before and after the cursor. */
export function tagInsertion(before: string, after: string, name: string) {
  const lead = !before || /\s$/.test(before) ? '' : /[\p{L}\p{N}]$/u.test(before) ? ', ' : ' '
  return lead + name + (after && !/^[\s,.!?;:]/.test(after) ? ' ' : '')
}
