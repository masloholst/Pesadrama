import { describe, expect, it } from 'vitest'
import { clearRecoveryBackup, readRecoveryBackup, RECOVERY_BACKUP_KEY, writeRecoveryBackup } from '../src/recovery'
import type { JournalBackup } from '../src/backup'

describe('local recovery backup', () => {
  it('round-trips the journal locally and can clear an intentional deletion', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    }
    const backup: JournalBackup = {
      version: 1,
      messages: [{ id: 'm1', text: '57.2', timestamp: 100, kind: 'weight', tagIds: [], createdAt: 100, updatedAt: 100 }],
    }

    writeRecoveryBackup(storage, backup)
    expect(values.has(RECOVERY_BACKUP_KEY)).toBe(true)
    expect(readRecoveryBackup(storage)).toEqual(backup)

    clearRecoveryBackup(storage)
    expect(readRecoveryBackup(storage)).toBeNull()
  })
})
