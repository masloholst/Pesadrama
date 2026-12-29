import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, DEFAULT_SETTINGS, initializeDatabase } from '../src/database'
import { createMessage } from '../src/logic'
import { clearLocalJournal, countPending, deleteAccountAndClear, markChanged, selectIncoming, stableStringify, syncOnce } from '../src/sync/engine'
import { pendingKey, type SyncBackend, type SyncRecord } from '../src/sync/types'
import type { Tag } from '../src/types'

const alice = { id: 'alice', email: 'alice@example.com' }
const bob = { id: 'bob', email: 'bob@example.com' }

/** In-memory server with the same rules as the SQL migration: per-user rows, newest change wins. */
function createFakeServer() {
  const rows = new Map<string, SyncRecord & { owner: string; revision: number }>()
  let revision = 0
  const server = { offline: false, rows, backendFor }
  function backendFor(owner: string): SyncBackend {
    return {
      name: 'fake',
      onAuthChange: () => () => undefined,
      signIn: async () => undefined,
      signUp: async () => 'signedIn',
      sendSignInLink: async () => undefined,
      setPassword: async () => undefined,
      getSearchPrompt: async () => '',
      saveSearchPrompt: async () => undefined,
      replaceOpenCall: async () => false,
      replaceApplications: async () => {},
      getDailyPrompts: async () => [],
      saveDailyPrompt: async () => 1,
      deleteDailyPrompt: async () => {},
      askPromptRerun: async () => {},
      getPromptImages: async () => [],
      addPromptImage: async () => {},
      deletePromptImage: async () => {},
      getPromptResults: async () => [],
      getGallery: async () => [],
      setReferenceRole: async () => {},
      keepAsReference: async () => {},
      setImageFeedback: async () => {},
      getGalleryImage: async () => '',
      deleteGalleryImage: async () => {},
      getImageThemes: async () => [],
      saveImageTheme: async () => 1,
      deleteImageTheme: async () => {},
      getDailyImages: async () => [],
      getImageReferences: async () => [],
      addImageReference: async () => {},
      deleteImageReference: async () => {},
      signOut: async () => undefined,
      deleteAccount: async () => {
        for (const key of rows.keys()) if (key.startsWith(`${owner}/`)) rows.delete(key)
      },
      async push(records) {
        if (server.offline) throw new Error('offline')
        for (const record of records) {
          const key = `${owner}/${pendingKey(record.collection, record.id)}`
          const current = rows.get(key)
          if (current && record.changedAt < current.changedAt) continue
          revision += 1
          rows.set(key, { ...structuredClone(record), owner, revision })
        }
      },
      async pull(cursor) {
        if (server.offline) throw new Error('offline')
        const found = [...rows.values()].filter((row) => row.owner === owner && row.revision > Number(cursor ?? 0))
        return { records: found.map(({ collection, id, data, changedAt, deleted }) => ({ collection, id, data, changedAt, deleted })), cursor: String(revision) }
      },
    }
  }
  return server
}

async function addMessage(text: string, kind: 'weight' | 'note' | 'sleep' = 'note', tagIds: string[] = []) {
  const message = createMessage(text, Date.now(), kind, tagIds)
  await db.messages.add(message)
  await markChanged('messages', [message.id])
  return message
}

const tag = (id: string, name: string): Tag => ({ id, name, color: '#fff', category: 'custom', usageCount: 0 })

beforeEach(async () => {
  await clearLocalJournal()
})

it('syncs the diary between devices, including a cleared day', async () => {
  const backend = createFakeServer().backendFor('alice')
  const entry = { id: '2026-12-18', lines: ['one', '', '', '', 'five'] }
  await db.diary.put(entry)
  await markChanged('diary', [entry.id])
  await syncOnce(backend, alice)
  await clearLocalJournal()
  await syncOnce(backend, alice)
  expect(await db.diary.toArray()).toEqual([entry])
  await db.diary.delete(entry.id)
  await markChanged('diary', [entry.id], Date.now() + 1000)
  await syncOnce(backend, alice)
  await clearLocalJournal()
  await syncOnce(backend, alice)
  expect(await db.diary.count()).toBe(0)
})

describe('sync helpers', () => {
  it('compares objects regardless of key order', () => {
    expect(stableStringify({ b: 1, a: { d: [1], c: undefined } })).toBe(stableStringify({ a: { d: [1] }, b: 1 }))
  })

  it('skips malformed records and older copies of locally changed ones', () => {
    const data = { ...createMessage('x', 1, 'note', []), id: 'm' }
    const record: SyncRecord = { collection: 'messages', id: 'm', data, changedAt: 10, deleted: false }
    expect(selectIncoming([{ ...record, data: { id: 'm' } }], new Map())).toEqual([])
    const pending = (changedAt: number) => new Map([['messages:m', { key: 'messages:m', collection: 'messages' as const, id: 'm', changedAt }]])
    expect(selectIncoming([record], pending(11))).toEqual([])
    expect(selectIncoming([record], pending(9))).toEqual([record])
  })
})

describe('sync engine', () => {
  it('uploads an existing local journal on first sign-in and restores it on another device', async () => {
    const server = createFakeServer()
    await db.tags.add(tag('tea', 'Tea')) // created before signing in, never queued
    await addMessage('57.1', 'weight', ['tea'])
    await db.settings.put({ id: 'main', value: { ...DEFAULT_SETTINGS, language: 'ru' } })
    await syncOnce(server.backendFor('alice'), alice)
    expect(await countPending()).toBe(0)

    await clearLocalJournal() // a brand-new device with default data
    expect(await db.tags.get('tea')).toBeUndefined()
    const { changed } = await syncOnce(server.backendFor('alice'), alice)
    expect(changed).toBe(true)
    expect((await db.tags.get('tea'))?.usageCount).toBe(1)
    expect((await db.measurements.toArray()).map((item) => item.grams)).toEqual([57100])
    expect((await db.settings.get('main'))?.value.language).toBe('ru') // defaults do not overwrite the cloud
  })

  it('propagates deletions', async () => {
    const server = createFakeServer()
    const backend = server.backendFor('alice')
    const message = await addMessage('secret')
    await syncOnce(backend, alice)
    await db.messages.delete(message.id)
    await markChanged('messages', [message.id], Date.now() + 1)
    await syncOnce(backend, alice)
    expect(server.rows.get(`alice/messages:${message.id}`)).toMatchObject({ deleted: true, data: null })
    await clearLocalJournal()
    await syncOnce(backend, alice)
    expect(await db.messages.count()).toBe(0)
  })

  it('keeps the newest edit when two devices change the same message', async () => {
    const server = createFakeServer()
    const backend = server.backendFor('alice')
    const message = await addMessage('original')
    await syncOnce(backend, alice)
    const remoteEdit = (text: string, changedAt: number) =>
      backend.push([{ collection: 'messages', id: message.id, data: { ...message, text }, changedAt, deleted: false }])
    const now = Date.now()

    await db.messages.update(message.id, { text: 'local older' })
    await markChanged('messages', [message.id], now + 10)
    await remoteEdit('remote newer', now + 20)
    await syncOnce(backend, alice)
    expect((await db.messages.get(message.id))?.text).toBe('remote newer')

    await remoteEdit('remote older', now + 30)
    await db.messages.update(message.id, { text: 'local newer' })
    await markChanged('messages', [message.id], now + 40)
    await syncOnce(backend, alice)
    expect((await db.messages.get(message.id))?.text).toBe('local newer')
    expect(server.rows.get(`alice/messages:${message.id}`)?.data).toMatchObject({ text: 'local newer' })
  })

  it('keeps changes queued while offline and sends them later', async () => {
    const server = createFakeServer()
    const backend = server.backendFor('alice')
    await syncOnce(backend, alice)
    const message = await addMessage('offline note')
    server.offline = true
    await expect(syncOnce(backend, alice)).rejects.toThrow('offline')
    expect(await countPending()).toBe(1)
    server.offline = false
    await syncOnce(backend, alice)
    expect(await countPending()).toBe(0)
    expect(server.rows.has(`alice/messages:${message.id}`)).toBe(true)
  })

  it('never uploads one account\'s journal to another', async () => {
    const server = createFakeServer()
    const message = await addMessage('alice only')
    await syncOnce(server.backendFor('alice'), alice)
    await syncOnce(server.backendFor('bob'), bob)
    expect(await db.messages.count()).toBe(0)
    expect(server.rows.has(`bob/messages:${message.id}`)).toBe(false)
  })

  it('deletes the account on the server and the journal on the device', async () => {
    const server = createFakeServer()
    const backend = server.backendFor('alice')
    await addMessage('gone')
    await syncOnce(backend, alice)
    await deleteAccountAndClear(backend)
    expect(server.rows.size).toBe(0)
    expect(await db.messages.count()).toBe(0)
    expect(await db.syncState.count()).toBe(0)
  })

  it('recreates default data only locally until sign-in', async () => {
    await initializeDatabase()
    expect(await countPending()).toBe(0)
  })
})
