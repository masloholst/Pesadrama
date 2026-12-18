import { expect, it } from 'vitest'
import { isBackupDue } from '../src/backupSchedule'

const day = 86400000
const now = 100 * day

it('asks for a backup two weeks after the first entry or the last copy', () => {
  const base = { firstEntryAt: now - 20 * day, lastBackupAt: 0, snoozedAt: 0, now }
  expect(isBackupDue({ ...base, firstEntryAt: null })).toBe(false)
  expect(isBackupDue({ ...base, firstEntryAt: now - 13 * day })).toBe(false)
  expect(isBackupDue(base)).toBe(true)
  expect(isBackupDue({ ...base, lastBackupAt: now - day })).toBe(false)
  expect(isBackupDue({ ...base, snoozedAt: now - 2 * day })).toBe(false)
  expect(isBackupDue({ ...base, snoozedAt: now - 3 * day })).toBe(true)
})
