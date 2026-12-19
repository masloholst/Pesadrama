import { expect, it } from 'vitest'
import { decodeText, LINE_LIMIT, parseDiaryText, toDiaryLines } from '../src/diaryImport'

const parse = (text: string, year = 2025) => parseDiaryText(text, year, '2026-12-19')
const ids = (text: string, year?: number) => parse(text, year).days.map((day) => day.id)

it('reads the usual ways to write a date', () => {
  for (const date of ['2025-12-18', '18.12.2025', '18/12/2025', '18.12.25', '18 декабря 2025 г.', '18 декабря 2025 года', 'четверг, 18 декабря 2025', 'Thu, Dec 18, 2025',
    'December 18th, 2025', '18 Dec 2025', '18 de diciembre de 2025', '## 18.12.2025', '18.12', '18 декабря', 'Dec 18:']) {
    expect(parse(`${date}\nwalk`).days, date).toEqual([{ id: '2025-12-18', lines: ['walk', '', '', '', ''] }])
  }
  expect(ids('05/06/2025 a\n06/25/2025 b')).toEqual(['2025-05-06', '2025-06-25'])
  expect(ids('05/06/2025 a')).toEqual(['2025-06-05'])
})

it('keeps the text next to the date and table cells', () => {
  expect(parse('18.12.2025 – гуляли\nкино').days[0].lines).toEqual(['гуляли', 'кино', '', '', ''])
  expect(parse('2025-12-18\ta\tb').days[0].lines).toEqual(['a', 'b', '', '', ''])
  expect(parse('2025-12-18;a;b').days[0].lines).toEqual(['a', 'b', '', '', ''])
  expect(parse('18.12.2025\n2) b\n4) d').days[0].lines).toEqual(['', 'b', '', 'd', ''])
})

it('does not take other numbers for dates', () => {
  expect(parse('18.12.2025\n8.10 - встала\n5 мая: вспомнила\n10.30 завтрак').days).toEqual([{ id: '2025-12-18', lines: ['8.10 - встала', '5 мая: вспомнила', '10.30 завтрак', '', ''] }])
  expect(ids('просто текст')).toEqual([])
})

it('leaves out dates after today and impossible ones', () => {
  const result = parse('20.12.2026\na\n31.02.2025\nb\n01.03.2025\nc')
  expect(result.days.map((day) => day.id)).toEqual(['2025-03-01'])
  expect(result.skipped).toEqual(['20.12.2026', '31.02.2025'])
})

it('asks for a year only when dates have none, and joins repeated days', () => {
  expect(parse('18.12\na', 2023)).toMatchObject({ needsYear: true, days: [{ id: '2023-12-18' }] })
  expect(parse('18.12.2025\na\n18.12.2025\nb')).toMatchObject({ needsYear: false, days: [{ lines: ['a', 'b', '', '', ''] }] })
})

it('fits any text into five lines without losing words', () => {
  const texts = Array.from({ length: 23 }, (_, index) => `sentence ${index} ${'word '.repeat(index)}`.trim())
  const lines = toDiaryLines(texts)!
  expect(lines).toHaveLength(5)
  expect(lines.every(Boolean)).toBe(true)
  expect(lines.join(' ')).toBe(texts.join(' '))
  const long = toDiaryLines(['слово '.repeat(1200).trim()])!
  expect(long.every((line) => line.length <= LINE_LIMIT)).toBe(true)
  expect(long.filter(Boolean).join(' ')).toBe('слово '.repeat(1200).trim())
  expect(toDiaryLines(['слово '.repeat(5000)])).toBeNull()
})

it('reads files from older Windows programs', () => {
  expect(decodeText(new Uint8Array([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]).buffer)).toBe('Привет')
  expect(decodeText(new TextEncoder().encode('Привет').buffer as ArrayBuffer)).toBe('Привет')
})
