import { useMemo, useState } from 'react'
import { FileUp, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { decodeText, parseDiaryText, type ImportedDay } from './diaryImport'
import { dayLabel } from './period'

const PREVIEW_DAYS = 30
const YEARS_BACK = 60

interface Props {
  /** Days that already have something written. */
  filled: Set<string>
  /** The current day, YYYY-MM-DD. */
  today: string
  language: string
  onImport: (days: ImportedDay[]) => Promise<void>
  onClose: () => void
}

export function DiaryImportDialog({ filled, today, language, onImport, onClose }: Props) {
  const { t } = useTranslation()
  const thisYear = Number(today.slice(0, 4))
  const [text, setText] = useState('')
  const [year, setYear] = useState(thisYear)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const { days, needsYear, skipped } = useMemo(() => parseDiaryText(text, year, today), [text, year, today])
  const taken = days.filter(({ id }) => filled.has(id)).length
  const chosen = replace ? days : days.filter(({ id }) => !filled.has(id))
  const label = (day: string) => dayLabel(day, language, new Date(`${today}T12:00:00`))

  const submit = async () => {
    setBusy(true)
    await onImport(chosen)
    setBusy(false)
  }

  return <div className="welcome-backdrop"><form className="edit-card tasks-dialog import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title"
    onSubmit={(event) => { event.preventDefault(); void submit() }}>
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="import-title">{t('importDiary')}</h2>
    <p className="tasks-empty">{t('importHelp')}</p>
    <label className="safety-button file-button"><FileUp aria-hidden="true" />{t('chooseTextFile')}
      <input type="file" accept="text/*,.txt,.md,.csv,.tsv" aria-label={t('chooseTextFile')} onChange={(event) => {
        const input = event.currentTarget
        void input.files?.[0]?.arrayBuffer().then((data) => { setText(decodeText(data)); input.value = '' })
      }} /></label>
    <textarea value={text} rows={6} aria-label={t('importText')} placeholder={t('importExample')} onChange={(event) => setText(event.target.value)} />
    {needsYear && <label>{t('importYear')}<select value={year} onChange={(event) => setYear(Number(event.target.value))}>
      {Array.from({ length: YEARS_BACK }, (_, index) => thisYear - index).map((value) => <option key={value}>{value}</option>)}</select></label>}
    {taken > 0 && <label>{t('importTaken', { total: taken })}<select value={replace ? 'replace' : 'keep'} onChange={(event) => setReplace(event.target.value === 'replace')}>
      <option value="keep">{t('importKeep')}</option><option value="replace">{t('importReplace')}</option></select></label>}
    {text.trim() && <div className="import-found">
      <p>{days.length ? t('importFound', { total: days.length }) : t('importNothing')}</p>
      {skipped.length > 0 && <p className="import-skipped">{t('importSkipped', { dates: skipped.slice(0, 10).join('; ') + (skipped.length > 10 ? '…' : '') })}</p>}
      {chosen.slice(0, PREVIEW_DAYS).map((day) => <div key={day.id}><strong>{label(day.id)}</strong>{day.lines.map((line, index) => line && <span key={index}>{index + 1}. {line}</span>)}</div>)}
      {chosen.length > PREVIEW_DAYS && <p>{t('importMore', { total: chosen.length - PREVIEW_DAYS })}</p>}
    </div>}
    <div className="edit-actions"><button type="button" className="button secondary" onClick={onClose}>{t('cancel')}</button>
      <button className="button primary" disabled={!chosen.length || busy}>{t('importAdd', { total: chosen.length })}</button></div>
  </form></div>
}
