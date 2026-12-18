import { parseBackup, type JournalBackup } from './backup'

export const RECOVERY_BACKUP_KEY = 'pesadrama-recovery-v1'

export function readRecoveryBackup(storage: Pick<Storage, 'getItem'>): JournalBackup | null {
  const saved = storage.getItem(RECOVERY_BACKUP_KEY)
  return saved ? parseBackup(saved) : null
}

export function writeRecoveryBackup(storage: Pick<Storage, 'setItem'>, backup: JournalBackup) {
  storage.setItem(RECOVERY_BACKUP_KEY, JSON.stringify(backup))
}

export function clearRecoveryBackup(storage: Pick<Storage, 'removeItem'>) {
  storage.removeItem(RECOVERY_BACKUP_KEY)
}
