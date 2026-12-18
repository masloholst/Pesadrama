import type { AppSettings, Measurement, Message, SleepSession, Tag } from './types'
import { parseWeight } from './logic'

export interface JournalBackup {
  version: 1
  exportedAt?: string
  messages: Message[]
  tags?: Tag[]
  settings?: AppSettings
  sleepSessions?: SleepSession[]
}

export function parseBackup(source: string): JournalBackup {
  const data = JSON.parse(source) as Partial<JournalBackup>
  if (data.version !== 1 || !Array.isArray(data.messages)) throw new Error('Unsupported or invalid backup format')
  const validKinds = ['weight', 'food', 'drink', 'sleep', 'note']
  if (!data.messages.every((item) =>
    item && typeof item.id === 'string' && typeof item.text === 'string' &&
    typeof item.timestamp === 'number' && Number.isFinite(item.timestamp) &&
    typeof item.kind === 'string' && validKinds.includes(item.kind) &&
    Array.isArray(item.tagIds) && item.tagIds.every((id) => typeof id === 'string'),
  )) throw new Error('Invalid messages in backup')
  if (data.tags !== undefined && (!Array.isArray(data.tags) || !data.tags.every((tag) =>
    tag && typeof tag.id === 'string' && typeof tag.name === 'string' && typeof tag.color === 'string' &&
    typeof tag.category === 'string' && typeof tag.usageCount === 'number',
  ))) throw new Error('Invalid tags in backup')
  if (data.sleepSessions !== undefined && (!Array.isArray(data.sleepSessions) || !data.sleepSessions.every((item) =>
    item && typeof item.id === 'string' && typeof item.startAt === 'number' &&
    typeof item.startMessageId === 'string' &&
    (item.endAt === undefined || typeof item.endAt === 'number') &&
    (item.endMessageId === undefined || typeof item.endMessageId === 'string'),
  ))) throw new Error('Invalid sleep data in backup')
  if (data.settings !== undefined && (!data.settings || !['ru', 'es', 'en'].includes(data.settings.language) ||
    !['light', 'dark', 'system'].includes(data.settings.theme) ||
    !['kg', 'lb'].includes(data.settings.unit) ||
    typeof data.settings.dayStart !== 'string' ||
    !/^\d{2}:\d{2}$/.test(data.settings.dayStart) ||
    !data.settings.goal || typeof data.settings.goal.enabled !== 'boolean' ||
    typeof data.settings.goal.startGrams !== 'number' || typeof data.settings.goal.endGrams !== 'number')) {
    throw new Error('Invalid settings in backup')
  }
  return data as JournalBackup
}

export function measurementsFromMessages(messages: Message[]): Measurement[] {
  return messages.flatMap((message) => {
    if (message.kind !== 'weight') return []
    const grams = parseWeight(message.text)
    return grams === null ? [] : [{ id: message.id, messageId: message.id, grams, timestamp: message.timestamp }]
  })
}
