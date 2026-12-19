import { isValidDiaryEntry, isValidMessage, isValidSettings, isValidTag } from '../backup'
import { db, initializeDatabase } from '../database'
import { rebuildDerived } from '../logic'
import type { AppSettings, DiaryEntry, Message, Tag } from '../types'
import { pendingKey, type AuthUser, type PendingChange, type SyncBackend, type SyncCollection, type SyncRecord } from './types'

// ---------- pure helpers (unit-tested) ----------

/** JSON with sorted keys: the server may reorder object keys (Postgres jsonb does). */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export function isValidRecord(record: SyncRecord): boolean {
  if (record.deleted) return record.collection !== 'settings'
  if (record.collection === 'messages') return isValidMessage(record.data) && record.data.id === record.id
  if (record.collection === 'tags') return isValidTag(record.data) && record.data.id === record.id
  if (record.collection === 'diary') return isValidDiaryEntry(record.data) && record.data.id === record.id
  return record.id === 'main' && isValidSettings(record.data)
}

/**
 * Chooses which incoming records to apply: the newest copy per record, skipping
 * records the user changed locally after the server copy (those win and get pushed).
 */
export function selectIncoming(records: SyncRecord[], pending: Map<string, PendingChange>): SyncRecord[] {
  const newest = new Map<string, SyncRecord>()
  for (const record of records) {
    if (!isValidRecord(record)) continue
    const key = pendingKey(record.collection, record.id)
    const current = newest.get(key)
    if (!current || record.changedAt >= current.changedAt) newest.set(key, record)
  }
  return [...newest.entries()]
    .filter(([key, record]) => {
      const local = pending.get(key)
      return !local || record.changedAt >= local.changedAt
    })
    .map(([, record]) => record)
}

// ---------- local database ----------

/** Records local edits for the next push. Call after every change to messages, tags or settings. */
export async function markChanged(collection: SyncCollection, ids: string[], changedAt = Date.now()) {
  if (!ids.length) return
  await db.pending.bulkPut(ids.map((id) => ({ key: pendingKey(collection, id), collection, id, changedAt })))
}

export const countPending = () => db.pending.count()

/** Rebuilds weight measurements, sleep sessions and tag usage counts from messages. */
export async function rebuildLocalDerived() {
  await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, db.tags, async () => {
    const messages = await db.messages.toArray()
    const { measurements, sleep } = rebuildDerived(messages)
    await db.measurements.clear()
    if (measurements.length) await db.measurements.bulkPut(measurements)
    await db.sleepSessions.clear()
    if (sleep.length) await db.sleepSessions.bulkPut(sleep)
    const counts = new Map<string, number>()
    for (const message of messages) for (const tagId of message.tagIds) counts.set(tagId, (counts.get(tagId) ?? 0) + 1)
    for (const tag of await db.tags.toArray()) {
      const usageCount = counts.get(tag.id) ?? 0
      if (tag.usageCount !== usageCount) await db.tags.update(tag.id, { usageCount })
    }
  })
}

/** Removes the journal from this device (used on sign-out and when another account signs in). */
export async function clearLocalJournal() {
  await db.transaction('rw', [db.messages, db.measurements, db.sleepSessions, db.tags, db.settings, db.diary, db.pending, db.syncState], async () => {
    await Promise.all([
      db.messages.clear(), db.measurements.clear(), db.sleepSessions.clear(), db.tags.clear(),
      db.settings.clear(), db.diary.clear(), db.pending.clear(), db.syncState.clear(),
    ])
  })
  await initializeDatabase()
}

async function readLocal(collection: SyncCollection, id: string): Promise<unknown | undefined> {
  if (collection === 'messages') return db.messages.get(id)
  if (collection === 'tags') return db.tags.get(id)
  if (collection === 'diary') return db.diary.get(id)
  return (await db.settings.get('main'))?.value
}

/** Comparable form of a record; tag usage counts are derived locally, so they are ignored. */
function comparable(collection: SyncCollection, data: unknown) {
  if (collection === 'tags' && data && typeof data === 'object') return stableStringify({ ...(data as Tag), usageCount: 0 })
  return stableStringify(data)
}

/** Applies server records locally. Returns how many actually changed something. */
async function applyIncoming(records: SyncRecord[], respectPending: boolean): Promise<number> {
  let changed = 0
  await db.transaction('rw', [db.messages, db.tags, db.settings, db.diary, db.pending], async () => {
    const pending = new Map((respectPending ? await db.pending.toArray() : []).map((item) => [item.key, item]))
    for (const record of selectIncoming(records, pending)) {
      const key = pendingKey(record.collection, record.id)
      if (pending.has(key)) await db.pending.delete(key)
      const local = await readLocal(record.collection, record.id)
      if (record.deleted) {
        if (local === undefined) continue
        if (record.collection === 'messages') await db.messages.delete(record.id)
        if (record.collection === 'tags') await db.tags.delete(record.id)
        if (record.collection === 'diary') await db.diary.delete(record.id)
        changed += 1
        continue
      }
      if (local !== undefined && comparable(record.collection, local) === comparable(record.collection, record.data)) continue
      if (record.collection === 'messages') await db.messages.put(record.data as Message)
      if (record.collection === 'tags') await db.tags.put({ ...(record.data as Tag), usageCount: (local as Tag | undefined)?.usageCount ?? 0 })
      if (record.collection === 'diary') await db.diary.put(record.data as DiaryEntry)
      if (record.collection === 'settings') await db.settings.put({ id: 'main', value: record.data as AppSettings })
      changed += 1
    }
  })
  if (changed) await rebuildLocalDerived()
  return changed
}

async function pushPending(backend: SyncBackend) {
  const pending = await db.pending.toArray()
  if (!pending.length) return
  const records: SyncRecord[] = []
  for (const change of pending) {
    const local = await readLocal(change.collection, change.id)
    records.push({
      collection: change.collection,
      id: change.id,
      data: local ?? null,
      deleted: local === undefined,
      changedAt: change.changedAt,
    })
  }
  await backend.push(records)
  // Drop only entries that were not edited again while the push was in flight.
  await db.transaction('rw', db.pending, async () => {
    for (const change of pending) {
      const current = await db.pending.get(change.key)
      if (current && current.changedAt === change.changedAt) await db.pending.delete(change.key)
    }
  })
}

/**
 * First sync of this device with an account: server data wins for records that exist
 * there, and everything that only exists locally is uploaded.
 */
async function linkAccount(backend: SyncBackend, user: AuthUser, previousUserId: string | null | undefined) {
  if (previousUserId && previousUserId !== user.id) await clearLocalJournal()
  const { records, cursor } = await backend.pull(null)
  await db.pending.clear()
  let changed = await applyIncoming(records, false)
  const remoteKeys = new Set(records.map((record) => pendingKey(record.collection, record.id)))
  const [messages, tags, settings, diary] = await Promise.all([db.messages.toArray(), db.tags.toArray(), db.settings.get('main'), db.diary.toArray()])
  const now = Date.now()
  const localOnly = (collection: SyncCollection, ids: string[]) => ids.filter((id) => !remoteKeys.has(pendingKey(collection, id)))
  await markChanged('messages', localOnly('messages', messages.map((item) => item.id)), now)
  await markChanged('tags', localOnly('tags', tags.map((item) => item.id)), now)
  await markChanged('diary', localOnly('diary', diary.map((item) => item.id)), now)
  if (settings) await markChanged('settings', localOnly('settings', ['main']), now)
  await pushPending(backend)
  await db.syncState.put({ id: 'main', userId: user.id, cursor, lastSyncedAt: Date.now() })
  if (previousUserId && previousUserId !== user.id) changed += 1
  return changed
}

let running: Promise<{ changed: boolean }> | null = null
let rerun = false

/** One full sync round: push local changes, then pull and apply remote ones. Calls are serialized. */
export function syncOnce(backend: SyncBackend, user: AuthUser): Promise<{ changed: boolean }> {
  if (running) {
    rerun = true
    return running
  }
  running = (async () => {
    let changed = false
    try {
      do {
        rerun = false
        const state = await db.syncState.get('main')
        if (state?.userId !== user.id) {
          changed = (await linkAccount(backend, user, state?.userId)) > 0 || changed
          continue
        }
        await pushPending(backend)
        const { records, cursor } = await backend.pull(state.cursor ?? null)
        changed = (await applyIncoming(records, true)) > 0 || changed
        await db.syncState.put({ ...state, cursor, lastSyncedAt: Date.now() })
      } while (rerun)
      return { changed }
    } finally {
      running = null
    }
  })()
  return running
}

/** Signs out and removes the account's journal from this device. */
export async function signOutAndClear(backend: SyncBackend) {
  await running?.catch(() => undefined)
  await backend.signOut()
  await clearLocalJournal()
}

/** Deletes the account on the server, then the journal on this device. */
export async function deleteAccountAndClear(backend: SyncBackend) {
  await running?.catch(() => undefined)
  await backend.deleteAccount()
  await clearLocalJournal()
}
