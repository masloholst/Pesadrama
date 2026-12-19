import { expect, it } from 'vitest'
import { parseBackup } from '../src/backup'
import { diaryDays, diaryLines } from '../src/diary'
import { buildDiarySheet } from '../src/excelReport'

const entry = (id: string, ...lines: string[]) => ({ id, lines })

it('shows the last seven days and archives older filled days', () => {
  const entries = [entry('2026-12-25', 'x'), entry('2026-12-26', 'recent'), entry('2025-01-05', 'old'), entry('2026-12-01', ' ')]
  expect(diaryDays(entries, new Date(2027, 0, 1, 23))).toEqual({
    recent: ['2027-01-01', '2026-12-31', '2026-12-30', '2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26'],
    archive: ['2026-12-25', '2025-01-05'],
  })
})

it('exports every filled day with one column per line', () => {
  const { data } = buildDiarySheet([entry('2025-01-05', 'old'), entry('2026-12-01', ' '), entry('2026-12-18', 'a', '', 'c')])
  expect(data.slice(1).map((row) => row.map((cell) => cell && (cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.value))))
    .toEqual([['2026-12-18', 'a', null, 'c', null, null], ['2025-01-05', 'old', null, null, null, null]])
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
