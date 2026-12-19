import { entriesSentence, type DailyReport } from './dailyReports'
import type { AppSettings } from './types'

const text = (value: string, extra = {}) => ({ type: String, value, ...extra })

/** One row per day, newest first; weights and dates are real numbers and dates, so Excel can sort and sum them. */
export function buildReportSheet(reports: DailyReport[], unit: AppSettings['unit']) {
  const weight = (grams: number | null | undefined) => grams == null ? null
    : { type: Number, value: Math.round((unit === 'kg' ? grams / 1000 : grams / 453.59237) * 100) / 100, format: '0.00' }
  const grams = (value: number | undefined) => value === undefined ? null : { type: Number, value, format: '0' }
  const header = ['Date', `First weight, ${unit}`, `Last weight, ${unit}`, 'Change, g', `Min, ${unit}`, `Max, ${unit}`, 'Range, g', `Goal, ${unit}`, 'Food, drinks and notes']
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

export async function downloadExcel(reports: DailyReport[], unit: AppSettings['unit'], fileName: string) {
  // Loaded on demand; the service worker keeps it available offline.
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const { data, options } = buildReportSheet(reports, unit)
  await writeExcelFile(data, options).toFile(fileName)
}
