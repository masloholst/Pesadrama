import { useMemo } from 'react'
import { CategoryScale, Chart as ChartJS, LinearScale, LineElement, PointElement, Tooltip, type ChartDataset } from 'chart.js'
import { FileSpreadsheet, LineChart } from 'lucide-react'
import { Line } from 'react-chartjs-2'
import { useTranslation } from 'react-i18next'
import { buildDailyReports, entriesSentence, signedGrams, weightAxis, type DailyReport, type DayWeight, type ReportPeriod } from './dailyReports'
import { downloadExcel } from './excelReport'
import { formatWeight, getDayStart } from './logic'
import { dayKey, periodBounds, type Period } from './period'
import { PeriodPicker } from './PeriodPicker'
import { useSavedView } from './viewMemory'
import type { AppSettings, Measurement, Message } from './types'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip)

const PERIODS: ReportPeriod[] = ['week', 'month', 'all']
const LINES = [
  { key: 'weight', color: '#cdb0ea', dash: [] },
  { key: 'goal', color: '#f5f4f6', dash: [6, 5] },
  { key: 'min', color: '#7fb6ea', dash: [] },
  { key: 'max', color: '#f08fa6', dash: [] },
  { key: 'change', color: '#efbb45', dash: [2, 4] },
  { key: 'range', color: '#6fcf97', dash: [2, 4] },
] as const
type LineKey = typeof LINES[number]['key']

interface Props {
  messages: Message[]
  measurements: Measurement[]
  settings: AppSettings
  now: number
  onError: (message: string) => void
}

export function Analytics({ messages, measurements, settings, now, onError }: Props) {
  const { t } = useTranslation()
  const [period, setPeriod] = useSavedView<ReportPeriod>('chart-period', 'week')
  // The tabs set the period of the chart, the buttons under the title that of the reports.
  const [reportPeriod, setReportPeriod] = useSavedView<Period>('reports-period', { kind: 'week' })
  const reports = useMemo(() => buildDailyReports({ messages, measurements, settings, period: 'all', now }), [messages, measurements, settings, now])
  const chartReports = useMemo(() => buildDailyReports({ messages, measurements, settings, period, now }), [messages, measurements, settings, period, now])
  const today = new Date(getDayStart(now, settings.dayStart))
  const bounds = periodBounds(reportPeriod, today)
  const visibleReports = reports.filter(({ day }) => {
    const key = dayKey(new Date(day))
    return key >= bounds.from && key <= bounds.to
  })
  const custom = reportPeriod.kind === 'custom'
  const downloadable = custom ? visibleReports : reports
  const thisYear = new Date(now).getFullYear()
  const dayLabel = (day: number) => new Date(day).toLocaleDateString(settings.language, {
    month: 'short', day: 'numeric', year: new Date(day).getFullYear() === thisYear ? undefined : 'numeric',
  })
  const weight = (grams: number) => `${formatWeight(grams, settings.unit)} ${settings.unit}`

  const saveExcel = () => {
    const date = new Date(now).toLocaleDateString('en-CA')
    downloadExcel(downloadable, settings.unit, `pesadrama-reports-${date}.xlsx`).catch(() => onError(t('excelFailed')))
  }

  return <section className="page-section analytics-page" aria-label={t('analytics')}>
    <div className="period-tabs">{PERIODS.map((value) =>
      <button key={value} className={period === value ? 'active' : ''} aria-pressed={period === value} onClick={() => setPeriod(value)}>{t(value)}</button>)}</div>
    <WeightChart reports={chartReports} unit={settings.unit} dailyStep={settings.goal.dailyStepGrams ?? 50} dayLabel={dayLabel} />
    <h2 className="reports-title">{t('dailyReports')}</h2>
    <PeriodPicker name="reports" period={reportPeriod} today={today} language={settings.language} onChange={setReportPeriod} />
    {visibleReports.length === 0 && <p className="reports-empty">{t(reports.length ? 'noReportsInPeriod' : 'noReports')}</p>}
    {visibleReports.map((report) => <article className="daily-report" key={report.day}>
      <header><h3>{dayLabel(report.day)}</h3>{report.goal !== null && <span>{t('goal')}: {weight(report.goal)}</span>}</header>
      {report.weight ? <>
        <p className="report-weight">{formatWeight(report.weight.first, settings.unit)} → {formatWeight(report.weight.last, settings.unit)} <small>{settings.unit}</small></p>
        <p>{t('change')}: {signedGrams(report.weight.change)}</p>
        <p className="report-range"><span>{t('min')} {weight(report.weight.min)}</span><span>{t('max')} {weight(report.weight.max)}</span><span>{t('range')} {report.weight.range} g</span></p>
      </> : <p>{t('noWeight')}</p>}
      {report.entries.length > 0 && <p>{entriesSentence(report.entries)}</p>}
    </article>)}
    {downloadable.length > 0 && <button className="safety-button primary reports-excel" onClick={saveExcel}><FileSpreadsheet aria-hidden="true" />{t(custom ? 'downloadDates' : 'downloadAll')}</button>}
  </section>
}

function WeightChart({ reports, unit, dailyStep, dayLabel }: { reports: DailyReport[]; unit: AppSettings['unit']; dailyStep: number; dayLabel: (day: number) => string }) {
  const { t } = useTranslation()
  const [hidden, setHidden] = useSavedView<LineKey[]>('chart-hidden', [])
  const days = reports.filter((report): report is DailyReport & { weight: DayWeight } => report.weight !== null).reverse()
  if (!days.length) return <div className="chart-card"><div className="chart-empty"><LineChart size={28} /><p>{t('emptyWeight')}</p></div></div>

  const inUnit = (grams: number) => unit === 'kg' ? grams / 1000 : grams / 453.59237
  const values: Record<LineKey, (number | null)[]> = {
    weight: days.map((day) => inUnit(day.weight.last)),
    goal: days.map((day) => day.goal === null ? null : inUnit(day.goal)),
    min: days.map((day) => inUnit(day.weight.min)),
    max: days.map((day) => inUnit(day.weight.max)),
    change: days.map((day) => day.weight.change),
    range: days.map((day) => day.weight.range),
  }
  // Symmetric, so that "0 g" is always in the middle of the right axis.
  const gramsLimit = Math.max(100, Math.ceil(Math.max(...days.map((day) => Math.max(Math.abs(day.weight.change), day.weight.range))) / 100) * 100)
  // The goal must stay visible; hiding its line zooms in on the weights alone.
  const shownGoals = hidden.includes('goal') ? [] : days.map((day) => day.goal)
  const bounds = weightAxis([...days.flatMap((day) => [day.weight.min, day.weight.max]), ...shownGoals].filter((grams) => grams !== null), dailyStep)
  const lines = LINES.filter(({ key }) => values[key].some((value) => value !== null))
  const datasets: ChartDataset<'line', (number | null)[]>[] = lines.map(({ key, color, dash }) => ({
    label: t(key), data: values[key], yAxisID: key === 'change' || key === 'range' ? 'grams' : 'y', hidden: hidden.includes(key),
    borderColor: color, backgroundColor: color, borderWidth: 2, borderDash: [...dash], tension: 0, spanGaps: true, clip: false,
    // Lines only; a single day has no line, so it keeps its point.
    pointRadius: days.length === 1 ? 4 : 0, pointHoverRadius: 4, pointHitRadius: 14,
  }))
  const axis = { color: '#b5b2b9', font: { size: 14 } }

  return <div className="chart-card">
    <div className="chart-legend">{lines.map(({ key, color, dash }) =>
      <button key={key} className={hidden.includes(key) ? 'muted' : ''} aria-pressed={!hidden.includes(key)}
        onClick={() => setHidden(hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key])}>
        <svg width="30" height="10" aria-hidden="true"><line x1="0" y1="5" x2="30" y2="5" stroke={color} strokeWidth="2" strokeDasharray={dash.join(' ')} /></svg>{t(key)}
      </button>)}</div>
    <div className="chart-units" aria-hidden="true"><span>{unit}</span><span>g</span></div>
    <div className="chart-canvas" style={{ height: Math.max(290, 50 + bounds.steps * 28) }}><Line data={{ labels: days.map(({ day }) => dayLabel(day)), datasets }} options={{
      responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ({ dataset, parsed }) =>
        `${dataset.label}: ${dataset.label === t('range') ? `${parsed.y ?? 0} g` : dataset.yAxisID === 'grams' ? signedGrams(parsed.y ?? 0) : `${(parsed.y ?? 0).toFixed(2)} ${unit}`}` } } },
      scales: {
        x: { offset: true, grid: { display: false }, ticks: { ...axis, maxRotation: 0, autoSkipPadding: 12 } },
        y: { min: inUnit(bounds.min), max: inUnit(bounds.max), grid: { color: 'rgba(125,125,125,.18)' }, ticks: { ...axis, stepSize: inUnit(bounds.step), autoSkip: false, callback: (value) => Number(value).toFixed(2) } },
        grams: { position: 'right', min: -gramsLimit, max: gramsLimit, grid: { display: false }, ticks: { ...axis, stepSize: gramsLimit / 2, callback: (value) => signedGrams(Number(value)) } },
      },
    }} /></div>
  </div>
}
