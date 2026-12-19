import Dexie, { type Table } from 'dexie'
import type { AppSettings, DiaryEntry, Measurement, Message, SleepSession, Tag } from './types'
import { storageName } from './preview'
import type { PendingChange, SyncState } from './sync/types'

export class PesaDramaDatabase extends Dexie {
  messages!: Table<Message, string>
  measurements!: Table<Measurement, string>
  tags!: Table<Tag, string>
  sleepSessions!: Table<SleepSession, string>
  settings!: Table<{ id: 'main'; value: AppSettings }, string>
  diary!: Table<DiaryEntry, string>
  /** Local changes not yet sent to the cloud (one row per changed record). */
  pending!: Table<PendingChange, string>
  /** Sync bookkeeping: which account this device is linked to and the pull cursor. */
  syncState!: Table<SyncState, string>

  constructor() {
    super(storageName('pesadrama'))
    this.version(1).stores({
      messages: 'id, timestamp, kind',
      measurements: 'id, messageId, timestamp',
      tags: 'id, name, category',
      sleepSessions: 'id, startAt, endAt',
      settings: 'id',
    })
    this.version(2).stores({
      pending: 'key, collection',
      syncState: 'id',
    })
    this.version(3).stores({ diary: 'id' }).upgrade((transaction) =>
      // Versions without a diary skipped its records, so the next sync reads everything again.
      transaction.table('syncState').toCollection().modify((state: SyncState) => { state.cursor = null }))
  }
}

export const db = new PesaDramaDatabase()

export const DEFAULT_TAGS: Tag[] = [
  { id: 'coffee', name: 'Coffee', color: '#F5E7D5', category: 'drink', unit: 'cup', sortOrder: 0, usageCount: 0 },
  { id: 'sleep', name: 'Sleep', color: '#E0E7F8', category: 'sleep', sortOrder: 1, usageCount: 0 },
]

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  theme: 'dark',
  dayStart: '00:00',
  unit: 'kg',
  onboardingComplete: true,
  defaultsVersion: 2,
  goal: { enabled: true, visible: true, startDate: '', startGrams: 0, endDate: '', endGrams: 0, paused: false, direction: 'lose', dailyStepGrams: 50 },
}

export async function initializeDatabase() {
  const language = 'en'
  const tagNames = ['Coffee', 'Sleep']
  const localizedDefaults: Record<string, string[]> = {
    coffee: ['Кофе', 'Café', 'Coffee'],
    sleep: ['Сон', 'Sueño', 'Sleep'],
  }
  await db.transaction('rw', db.tags, db.settings, async () => {
    if ((await db.tags.count()) === 0) {
      await db.tags.bulkPut(DEFAULT_TAGS.map((tag, index) => ({ ...tag, name: tagNames[index] })))
    } else {
      for (const tag of await db.tags.toArray()) {
        const names = localizedDefaults[tag.id]
        const index = DEFAULT_TAGS.findIndex((defaultTag) => defaultTag.id === tag.id)
        const defaultTag = DEFAULT_TAGS[index]
        if (names?.includes(tag.name) && defaultTag) {
          await db.tags.update(tag.id, { name: tagNames[index], color: defaultTag.color })
        }
      }
    }
    const storedTags = await db.tags.toArray()
    const initialOrder = [...storedTags].sort((a, b) => {
      const starterRank = (tag: Tag) => tag.id === 'coffee' ? 0 : tag.id === 'sleep' ? 1 : 2
      return starterRank(a) - starterRank(b)
        || Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
        || b.usageCount - a.usageCount
    })
    let nextSortOrder = Math.max(-1, ...storedTags.map((tag) => tag.sortOrder ?? -1))
    for (const tag of initialOrder) {
      if (tag.sortOrder === undefined) {
        nextSortOrder += 1
        await db.tags.update(tag.id, { sortOrder: nextSortOrder })
      }
    }
    const savedSettings = await db.settings.get('main')
    if (!savedSettings) {
      await db.settings.put({ id: 'main', value: { ...DEFAULT_SETTINGS, language } })
    } else if (savedSettings.value.defaultsVersion !== 2) {
      const needsFirstRunDefaults = !savedSettings.value.onboardingComplete
      const currentGoal = savedSettings.value.goal
      const legacyStart = currentGoal.startDate ? new Date(`${currentGoal.startDate}T00:00:00`) : null
      const legacyEnd = currentGoal.endDate ? new Date(`${currentGoal.endDate}T00:00:00`) : null
      const legacyDays = legacyStart && legacyEnd
        ? Math.max(1, Math.round((legacyEnd.getTime() - legacyStart.getTime()) / 86400000))
        : 1
      const legacyDirection = currentGoal.startGrams <= 0 || currentGoal.endGrams <= 0
        ? 'lose'
        : currentGoal.endGrams < currentGoal.startGrams
        ? 'lose'
        : currentGoal.endGrams > currentGoal.startGrams ? 'gain' : 'maintain'
      const calculatedDailyStep = Math.round(Math.abs(currentGoal.endGrams - currentGoal.startGrams) / legacyDays)
      await db.settings.put({
        id: 'main',
        value: {
          ...savedSettings.value,
          defaultsVersion: 2,
          language: needsFirstRunDefaults ? language : savedSettings.value.language,
          theme: needsFirstRunDefaults || savedSettings.value.theme === 'system' ? 'dark' : savedSettings.value.theme,
          onboardingComplete: true,
          goal: {
            ...currentGoal,
            enabled: currentGoal.endGrams > 0 ? currentGoal.enabled : true,
            visible: true,
            paused: false,
            direction: currentGoal.direction ?? legacyDirection,
            dailyStepGrams: currentGoal.dailyStepGrams ?? (calculatedDailyStep > 0 ? calculatedDailyStep : 50),
          },
        },
      })
    }
  })
}
