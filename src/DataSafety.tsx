import { CircleCheck, CircleX, FileUp, Save, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isBackupFresh, LAST_BACKUP_KEY } from './backupSchedule'

interface Props {
  /** The owner's journal is also kept in a cloud account. */
  synced: boolean
  language: string
  now: number
  onSave: () => Promise<void>
  onRestore: (file?: File) => Promise<void>
}

const OUTCOMES = [
  ['safeReopen', true], ['safeOffline', true], ['safeHistory', true],
  ['lostCookies', false], ['lostBrowser', false], ['lostPhone', false],
] as const

/** Top of Settings: where the journal is, whether a backup exists, and what can delete it. */
export function DataSafety({ synced, language, now, onSave, onRestore }: Props) {
  const { t } = useTranslation()
  const lastBackupAt = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0
  const fresh = isBackupFresh(lastBackupAt, now)
  const backupText = lastBackupAt
    ? t('backupSavedOn', { date: new Date(lastBackupAt).toLocaleDateString(language, { month: 'short', day: 'numeric' }) })
    : t('backupNotSaved')

  return (
    <div className="data-safety">
      <h1>{t(synced ? 'storedSynced' : 'storedOnDevice')}</h1>
      <p>{t('storedWarning')}</p>
      <ul className="safety-list">
        <li className="good"><CircleCheck aria-hidden="true" /><span>{t('onThisDevice')}</span><strong>{t('saved')}</strong></li>
        <li className={fresh ? 'good' : 'warn'}>{fresh ? <CircleCheck aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}<span>{t('backup')}</span><strong>{backupText}</strong></li>
      </ul>
      <button className="safety-button primary" onClick={() => void onSave()}><Save aria-hidden="true" />{t('saveBackup')}</button>
      <small>{t('saveWeekly')}</small>
      <label className="safety-button file-button"><FileUp aria-hidden="true" />{t('restoreBackup')}
        <input type="file" accept="application/json,.json" aria-label={t('restoreBackup')} onChange={(event) => {
          const input = event.currentTarget
          // Reset afterwards so that the same file can be chosen again.
          void onRestore(input.files?.[0]).finally(() => { input.value = '' })
        }} />
      </label>
      <h2>{t('whenSafe')}</h2>
      <ul className="safety-list">
        {OUTCOMES.map(([key, kept]) => <li key={key} className={kept ? 'good' : 'bad'}>
          {kept ? <CircleCheck aria-hidden="true" /> : <CircleX aria-hidden="true" />}<span>{t(key)}</span><strong>{t(kept ? 'kept' : 'lost')}</strong>
        </li>)}
      </ul>
    </div>
  )
}
