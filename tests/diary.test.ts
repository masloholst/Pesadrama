import { describe, expect, it } from 'vitest'
import { parseBackup } from '../src/backup'
import { diaryDays, diaryLines, groupByDate, pastDiaryYears, tagInsertion } from '../src/diary'
import { monthDays, periodBounds } from '../src/period'
import { buildDiarySheet } from '../src/excelReport'

const entry = (id: string, ...lines: string[]) => ({ id, lines })

describe('diary period', () => {
  const entries = [entry('2026-12-25', 'x'), entry('2026-12-26', 'recent'), entry('2025-01-05', 'old'), entry('2026-12-01', ' ')]
  const today = new Date(2027, 0, 1, 23)
  const week = ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']

  it('shows seven full days, or older filled days too', () => {
    expect(diaryDays(entries, today, { kind: 'week' })).toEqual(week)
    expect(diaryDays(entries, today, { kind: 'month' })).toEqual(['2026-12-25', ...week])
  })

  it('covers whole days and includes both ends', () => {
    expect(periodBounds({ kind: 'week' }, today)).toEqual({ from: '2026-12-26', to: '2027-01-01' })
    expect(periodBounds({ kind: 'month' }, today)).toEqual({ from: '2026-12-03', to: '2027-01-01' })
  })

  it('lists the days of a month, including a leap February', () => {
    expect(monthDays(new Date(2028, 1, 10))).toHaveLength(29)
    expect(monthDays(new Date(2026, 10, 1)).slice(-1)).toEqual(['2026-11-30'])
  })

  it('shows every day of a short chosen period, in either order, and only filled days of a long one', () => {
    expect(diaryDays(entries, today, { kind: 'custom', from: '2026-12-02', to: '2026-11-30' })).toEqual(['2026-11-30', '2026-12-01', '2026-12-02'])
    expect(diaryDays(entries, today, { kind: 'custom', from: '2025-01-01', to: '2026-12-25' })).toEqual(['2025-01-05', '2026-12-25'])
  })
})

it('separates an inserted tag from the text around it', () => {
  expect(tagInsertion('', '', 'дота')).toBe('дота')
  expect(tagInsertion('гуляли', '', 'дота')).toBe(', дота')
  expect(tagInsertion('гуляли ', 'и ели', 'дота')).toBe('дота ')
  expect(tagInsertion('гуляли.', ', ели', 'дота')).toBe(' дота')
})

it('exports every filled day with one column per line', () => {
  const { data } = buildDiarySheet([entry('2025-01-05', 'old'), entry('2026-12-01', ' '), { ...entry('2026-12-18', 'a', '', 'c'), tasks: [{ id: 't', name: 'run' }, { id: 'u', name: 'read' }] }])
  expect(data.slice(1).map((row) => row.map((cell) => cell && (cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.value))))
    .toEqual([['2026-12-18', 'a', null, 'c', null, null, 'run, read'], ['2025-01-05', 'old', null, null, null, null, null]])
})

it('finds the same date in past years', () => {
  const entries = [entry('2024-12-18', 'b'), entry('2026-12-18', 'now'), entry('2025-12-18', 'a'), entry('2025-12-17', 'other'), entry('2023-12-18', ' ')]
  expect(groupByDate(entries).get('12-18')?.map((item) => item.id)).toEqual(['2026-12-18', '2025-12-18', '2024-12-18'])
  expect(pastDiaryYears(entries, new Date(2026, 11, 19))).toEqual([2025, 2024])
})

it('always has five lines', () => {
  expect(diaryLines(entry('2026-12-18', 'a'))).toEqual(['a', '', '', '', ''])
  expect(diaryLines()).toHaveLength(5)
})

it('keeps the diary in backups and still reads older ones', () => {
  const diary = [entry('2026-12-18', 'a')]
  expect(parseBackup(JSON.stringify({ version: 1, messages: [], diary })).diary).toEqual(diary)
  expect(parseBackup(JSON.stringify({ version: 1, messages: [] })).diary).toBeUndefined()
  expect(() => parseBackup(JSON.stringify({ version: 1, messages: [], diary: [{ id: 'x', lines: [] }] }))).toThrow('Invalid diary')
})
