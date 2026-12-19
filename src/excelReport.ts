import { entriesSentence, type DailyReport } from './dailyReports'
import { DIARY_LINES, diaryLines, filledDiary } from './diary'
import type { AppSettings, DiaryEntry } from './types'

const text = (value: string, extra = {}) => ({ type: String, value, ...extra })

/** One row per day, newest first; weights and dates are real numbers and dates, so Excel can sort and sum them. */
export function buildReportSheet(reports: DailyReport[], unit: AppSettings['unit']) {
  const weight = (grams: number | null | undefined) => grams == null ? null
    : { type: Number, value: Math.round((unit === 'kg' ? grams / 1000 : grams / 453.59237) * 100) / 100, format: '0.00' }
  const grams = (value: number | undefined) => value === undefined ? null : { type: Number, value, format: '0' }
  const header = ['Date', `Previous weight, ${unit}`, `Last weight, ${unit}`, 'Change, g', `Min, ${unit}`, `Max, ${unit}`, 'Range, g', `Goal, ${unit}`, 'Food, drinks and notes']
    .map((title) => text(title, { fontWeight: 'bold' as const, wrap: true }))
  const rows = reports.map(({ day, weight: w, goal, entries }) => {
    const date = new Date(day)
    return [
      // Spreadsheets have no time zones: the library writes the UTC date.
      { type: Date, value: new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())), format: 'yyyy-mm-dd' },
      weight(w?.first), weight(w?.last), grams(w?.change), weight(w?.min), weight(w?.max), grams(w?.range), weight(goal),
      entries.length ? text(entriesSentence(entries), { wrap: true }) : null,
    ]
  })
  return {
    data: [header, ...rows],
    options: { sheet: 'Daily reports', stickyRowsCount: 1, columns: [12, 13, 13, 11, 10, 10, 10, 10, 60].map((width) => ({ width })) },
  }
}

/** One row per filled day, newest first, with a column for each of the five lines and one for the tasks. */
export function buildDiarySheet(entries: DiaryEntry[]) {
  const header = ['Date', ...Array.from({ length: DIARY_LINES }, (_, index) => `Line ${index + 1}`), 'Tasks']
    .map((title) => text(title, { fontWeight: 'bold' as const }))
  const rows = filledDiary(entries).map((entry) => [
    { type: Date, value: new Date(`${entry.id}T00:00:00Z`), format: 'yyyy-mm-dd' },
    ...diaryLines(entry).map((line) => line.trim() ? text(line.trim(), { wrap: true }) : null),
    entry.tasks?.length ? text(entry.tasks.map((task) => task.name).join(', '), { wrap: true }) : null,
  ])
  return {
    data: [header, ...rows],
    options: { sheet: 'Diary', stickyRowsCount: 1, columns: [12, ...Array(DIARY_LINES + 1).fill(40)].map((width: number) => ({ width })) },
  }
}

export async function downloadDiary(entries: DiaryEntry[], fileName: string) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const { data, options } = buildDiarySheet(entries)
  await writeExcelFile(data, options).toFile(fileName)
}

export async function downloadExcel(reports: DailyReport[], unit: AppSettings['unit'], fileName: string) {
  // Loaded on demand; the service worker keeps it available offline.
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const { data, options } = buildReportSheet(reports, unit)
  await writeExcelFile(data, options).toFile(fileName)
}
