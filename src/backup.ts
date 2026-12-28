import type { AppSettings, DiaryEntry, Measurement, Message, SleepSession, Tag } from './types'
import { parseWeight } from './logic'
import { isApplication } from './applications'
import { COURSE_DAYS, MAX_DOSES } from './tasks'

export interface JournalBackup {
  version: 1
  exportedAt?: string
  messages: Message[]
  tags?: Tag[]
  settings?: AppSettings
  diary?: DiaryEntry[]
  sleepSessions?: SleepSession[]
}

const VALID_KINDS = ['weight', 'food', 'drink', 'sleep', 'note']

// Shape checks shared by backup import and cloud sync: both receive data the app did not just create.
export function isValidMessage(item: unknown): item is Message {
  const value = item as Partial<Message> | null
  return Boolean(value) && typeof value!.id === 'string' && typeof value!.text === 'string' &&
    typeof value!.timestamp === 'number' && Number.isFinite(value!.timestamp) &&
    typeof value!.kind === 'string' && VALID_KINDS.includes(value!.kind) &&
    Array.isArray(value!.tagIds) && value!.tagIds.every((id) => typeof id === 'string')
}

function isValidTask(task: Tag['task']) {
  const schedule = task?.schedule
  const within = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max
  if (!schedule || typeof task.since !== 'string') return false
  switch (schedule.kind) {
    case 'daily': return true
    case 'weekly': return within(schedule.weekday, 0, 6)
    case 'monthly': return within(schedule.day, 1, 31)
    case 'yearly': return within(schedule.month, 0, 11) && within(schedule.day, 1, 31)
    case 'once': return /^\d{4}-\d{2}-\d{2}$/.test(schedule.date)
    case 'course': return /^\d{4}-\d{2}-\d{2}$/.test(schedule.start) && within(schedule.days, 1, COURSE_DAYS) && within(schedule.every, 1, 31) && within(schedule.perDay, 1, MAX_DOSES)
      && (schedule.time === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.time)) && (schedule.hours === undefined || within(schedule.hours, 1, 24))
    default: return false
  }
}

export function isValidTag(item: unknown): item is Tag {
  const value = item as Partial<Tag> | null
  return Boolean(value) && typeof value!.id === 'string' && typeof value!.name === 'string' && typeof value!.color === 'string' &&
    typeof value!.category === 'string' && typeof value!.usageCount === 'number' &&
    (value!.category !== 'task' || isValidTask(value!.task))
}

export function isValidDiaryEntry(item: unknown): item is DiaryEntry {
  const value = item as Partial<DiaryEntry> | null
  return Boolean(value) && typeof value!.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value!.id) &&
    Array.isArray(value!.lines) && value!.lines.every((line) => typeof line === 'string') &&
    isDoneList(value!.tasks) && isDoneList(value!.flow) && (value!.flow ?? []).every((thing) => thing.done === undefined || typeof thing.done === 'boolean') &&
    (value!.flowOrder === undefined || (Array.isArray(value!.flowOrder) && value!.flowOrder.every((id) => typeof id === 'string')))
}

const isDoneList = (list: unknown) => list === undefined || (Array.isArray(list) && list.every((task) => typeof task?.id === 'string' && typeof task.name === 'string'))

export function isValidSleepSession(item: unknown): item is SleepSession {
  const value = item as Partial<SleepSession> | null
  return Boolean(value) && typeof value!.id === 'string' && typeof value!.startAt === 'number' &&
    typeof value!.startMessageId === 'string' &&
    (value!.endAt === undefined || typeof value!.endAt === 'number') &&
    (value!.endMessageId === undefined || typeof value!.endMessageId === 'string')
}

export function isValidSettings(item: unknown): item is AppSettings {
  const value = item as Partial<AppSettings> | null
  return Boolean(value) && typeof value!.language === 'string' && ['ru', 'es', 'en'].includes(value!.language) &&
    typeof value!.theme === 'string' && ['light', 'dark', 'system'].includes(value!.theme) &&
    typeof value!.unit === 'string' && ['kg', 'lb'].includes(value!.unit) &&
    typeof value!.dayStart === 'string' && /^\d{2}:\d{2}$/.test(value!.dayStart) &&
    Boolean(value!.goal) && typeof value!.goal!.enabled === 'boolean' &&
    typeof value!.goal!.startGrams === 'number' && typeof value!.goal!.endGrams === 'number' &&
    (value!.flowDaily === undefined || (Array.isArray(value!.flowDaily) && value!.flowDaily.every((item) => typeof item?.id === 'string' && typeof item.name === 'string' && typeof item.since === 'string' && (item.schedule === undefined || isValidTask({ schedule: item.schedule, since: item.since }))))) &&
    (value!.applications === undefined || (Array.isArray(value!.applications) && value!.applications.every(isApplication))) &&
    (value!.savedWorks === undefined || (Array.isArray(value!.savedWorks) && value!.savedWorks.every((work) => typeof work === 'string'))) &&
    (value!.later === undefined || (Array.isArray(value!.later) && value!.later.every((item) => typeof item?.id === 'string' && typeof item.day === 'string' && typeof item.title === 'string' && typeof item.text === 'string')))
}

export function parseBackup(source: string): JournalBackup {
  const data = JSON.parse(source) as Partial<JournalBackup>
  if (data.version !== 1 || !Array.isArray(data.messages)) throw new Error('Unsupported or invalid backup format')
  if (!data.messages.every(isValidMessage)) throw new Error('Invalid messages in backup')
  if (data.tags !== undefined && (!Array.isArray(data.tags) || !data.tags.every(isValidTag))) throw new Error('Invalid tags in backup')
  if (data.sleepSessions !== undefined && (!Array.isArray(data.sleepSessions) || !data.sleepSessions.every(isValidSleepSession))) {
    throw new Error('Invalid sleep data in backup')
  }
  if (data.settings !== undefined && !isValidSettings(data.settings)) throw new Error('Invalid settings in backup')
  if (data.diary !== undefined && (!Array.isArray(data.diary) || !data.diary.every(isValidDiaryEntry))) throw new Error('Invalid diary in backup')
  return data as JournalBackup
}

export function measurementsFromMessages(messages: Message[]): Measurement[] {
  return messages.flatMap((message) => {
    if (message.kind !== 'weight') return []
    const grams = parseWeight(message.text)
    return grams === null ? [] : [{ id: message.id, messageId: message.id, grams, timestamp: message.timestamp }]
  })
}
