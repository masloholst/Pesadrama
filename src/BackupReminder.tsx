import { useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isBackupDue, LAST_BACKUP_KEY, SNOOZED_KEY } from './backupSchedule'

const readTime = (key: string) => Number(localStorage.getItem(key)) || 0

/** Banner that asks to save the journal to a file every week. */
export function BackupReminder({ firstEntryAt, now, onSave }: { firstEntryAt: number | null; now: number; onSave: () => Promise<void> }) {
  const { t } = useTranslation()
  const [, setDismissed] = useState(0)
  if (!isBackupDue({ firstEntryAt, lastBackupAt: readTime(LAST_BACKUP_KEY), snoozedAt: readTime(SNOOZED_KEY), now })) return null
  const snooze = () => {
    localStorage.setItem(SNOOZED_KEY, String(Date.now()))
    setDismissed(Date.now())
  }
  return (
    <aside className="backup-reminder">
      <p>{t('backupReminder')}</p>
      <div>
        <button className="button primary" onClick={() => void onSave().then(() => setDismissed(Date.now()))}><Download size={15} />{t('saveCopy')}</button>
        <button className="button secondary" onClick={snooze}>{t('later')}</button>
      </div>
    </aside>
  )
}
