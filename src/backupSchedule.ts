import { storageName } from './preview'

export const LAST_BACKUP_KEY = storageName('pesadrama-last-backup')
export const SNOOZED_KEY = storageName('pesadrama-backup-snoozed')

const DAY_MS = 86400000
const BACKUP_EVERY_MS = 7 * DAY_MS
const SNOOZE_MS = DAY_MS

export const isBackupFresh = (lastBackupAt: number, now: number) => now - lastBackupAt < BACKUP_EVERY_MS

/** A copy is due a week after the last one (or after the first entry), unless recently postponed. */
export function isBackupDue({ firstEntryAt, lastBackupAt, snoozedAt, now }: { firstEntryAt: number | null; lastBackupAt: number; snoozedAt: number; now: number }) {
  if (firstEntryAt === null) return false
  return now - Math.max(firstEntryAt, lastBackupAt) >= BACKUP_EVERY_MS && now - snoozedAt >= SNOOZE_MS
}
