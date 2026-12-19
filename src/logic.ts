import type { AppSettings, EntryKind, Message, Measurement, SleepSession, Tag } from './types'

export function parseWeight(text: string): number | null {
  const value = text.trim().replace(',', '.')
  const match = value.match(/^(?:вес\s*)?(\d{1,3}(?:\.\d{0,3})?)\s*(?:кг|kg|килограмм(?:а|ов)?|lb|фунт(?:а|ов)?)?$/i)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0 || amount > 500) return null
  const isPounds = /(?:lb|фунт(?:а|ов)?)$/i.test(value)
  return Math.round(amount * (isPounds ? 453.59237 : 1000))
}

export function recognizeTags(text: string, tags: Tag[]): Tag[] {
  const normalized = text.toLocaleLowerCase()
  return tags.filter((tag) => tag.name.trim() && normalized.includes(tag.name.toLocaleLowerCase()))
}

export function getSleepAction(text: string): 'start' | 'end' | null {
  if (/легла спать|уснула|went to sleep|fell asleep|me acosté|me dormí|me fui a dormir/i.test(text)) return 'start'
  if (/проснулась|woke up|me desperté/i.test(text)) return 'end'
  return null
}

export function inferEntry(text: string, tags: Tag[]): { kind: EntryKind; tagIds: string[]; grams?: number } {
  const grams = parseWeight(text)
  const matches = recognizeTags(text, tags)
  if (grams !== null) return { kind: 'weight', tagIds: matches.map((tag) => tag.id), grams }
  if (matches.some((tag) => tag.category === 'sleep') || /легла спать|проснулась|уснула|сон|sleep|sueño/i.test(text) || getSleepAction(text)) {
    return { kind: 'sleep', tagIds: matches.map((tag) => tag.id) }
  }
  if (matches.some((tag) => tag.category === 'drink') || /кофе|выпила|мате|вода|чай/i.test(text)) {
    return { kind: 'drink', tagIds: matches.map((tag) => tag.id) }
  }
  if (matches.some((tag) => tag.category === 'food') || /съел|съела|поел|поела|печень|шоколад|еда/i.test(text)) {
    return { kind: 'food', tagIds: matches.map((tag) => tag.id) }
  }
  return { kind: 'note', tagIds: matches.map((tag) => tag.id) }
}

export function getDayStart(timestamp: number, dayStart: string): number {
  const [hours, minutes] = dayStart.split(':').map(Number)
  const date = new Date(timestamp)
  date.setHours(hours || 0, minutes || 0, 0, 0)
  if (timestamp < date.getTime()) date.setDate(date.getDate() - 1)
  return date.getTime()
}

/** Makes `grams` the target for `day` (YYYY-MM-DD); the daily step is applied from the next day on. */
export function anchorGoal(goal: AppSettings['goal'], grams: number, day: string): AppSettings['goal'] {
  return { ...goal, startGrams: grams, endGrams: grams, startDate: grams > 0 ? day : '', enabled: true, visible: true, paused: false }
}

export function getGoalGrams(date: Date, settings: AppSettings): number | null {
  const goal = settings.goal
  if (!goal.enabled || goal.endGrams <= 0) return null
  const currentDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  if (goal.direction === 'maintain') return goal.endGrams
  if (goal.direction) {
    if (!goal.startDate || goal.startGrams <= 0) return null
    const startDate = new Date(`${goal.startDate}T00:00:00`)
    if (!Number.isFinite(startDate.getTime())) return null
    const currentDay = Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate())
    const startDay = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
    const days = Math.floor((currentDay - startDay) / 86400000)
    if (days < 0) return null
    const dailyStep = Math.max(1, Math.round(goal.dailyStepGrams ?? 50))
    const change = dailyStep * days
    // A separate final weight exists only in older goals; otherwise the target keeps moving daily.
    if (goal.direction === 'lose') return Math.max(goal.endGrams < goal.startGrams ? goal.endGrams : 1, goal.startGrams - change)
    return goal.endGrams > goal.startGrams ? Math.min(goal.endGrams, goal.startGrams + change) : goal.startGrams + change
  }
  if (!goal.startDate || !goal.endDate) return null
  const start = new Date(`${goal.startDate}T00:00:00`).getTime()
  const end = new Date(`${goal.endDate}T00:00:00`).getTime()
  const current = currentDate.getTime()
  if (current < start || current > end) return null
  if (end <= start) return goal.endGrams
  const progress = (current - start) / (end - start)
  return Math.round(goal.startGrams + (goal.endGrams - goal.startGrams) * progress)
}

export function calculateSummary(messages: Message[], measurements: Measurement[], sleep: SleepSession[], dayStart: string, referenceTime = Date.now()) {
  const today = getDayStart(referenceTime, dayStart)
  const dayMessages = messages.filter((message) => getDayStart(message.timestamp, dayStart) === today)
  const dayMeasurements = measurements.filter((measurement) => getDayStart(measurement.timestamp, dayStart) === today)
    .sort((a, b) => a.timestamp - b.timestamp)
  const weights = dayMeasurements.map((measurement) => measurement.grams)
  const sessions = sleep.filter((session) => session.endAt && getDayStart(session.endAt, dayStart) === today)
  const sleepMinutes = sessions.reduce((sum, session) => sum + Math.max(0, session.endAt! - session.startAt) / 60000, 0)
  return {
    messages: dayMessages,
    measurements: dayMeasurements,
    first: weights[0] ?? null,
    last: weights.at(-1) ?? null,
    min: weights.length ? Math.min(...weights) : null,
    max: weights.length ? Math.max(...weights) : null,
    range: weights.length > 1 ? Math.max(...weights) - Math.min(...weights) : null,
    sleepMinutes: Math.round(sleepMinutes),
    foodAndDrink: dayMessages.filter((message) => message.kind === 'food' || message.kind === 'drink'),
    notes: dayMessages.filter((message) => message.kind === 'note'),
  }
}

export function formatWeight(grams: number, unit: 'kg' | 'lb' = 'kg') {
  const value = unit === 'kg' ? grams / 1000 : grams / 453.59237
  return value.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function createMessage(text: string, timestamp: number, kind: EntryKind, tagIds: string[]): Message {
  return { id: crypto.randomUUID(), text, timestamp, kind, tagIds, createdAt: Date.now(), updatedAt: Date.now() }
}

export function applyMessage(message: Message, existingMeasurements: Measurement[], sleep: SleepSession[]) {
  const weight = message.kind === 'weight' ? parseWeight(message.text) : null
  const measurement = weight === null ? null : {
    id: message.id, messageId: message.id, grams: weight, timestamp: message.timestamp,
  }
  const updatedMeasurements = existingMeasurements.filter((item) => item.messageId !== message.id)
  if (measurement) updatedMeasurements.push(measurement)

  const updatedSleep = sleep.filter((session) => session.startMessageId !== message.id && session.endMessageId !== message.id)
  const sleepAction = message.kind === 'sleep' ? getSleepAction(message.text) : null
  const isSleepStart = sleepAction === 'start'
  const isSleepEnd = sleepAction === 'end'
  if (isSleepStart) updatedSleep.push({ id: message.id, startAt: message.timestamp, startMessageId: message.id })
  if (isSleepEnd) {
    const active = updatedSleep.filter((session) => !session.endAt).sort((a, b) => b.startAt - a.startAt)[0]
    if (active) {
      active.endAt = message.timestamp
      active.endMessageId = message.id
    }
  }
  return { measurements: updatedMeasurements, sleep: updatedSleep }
}

/** Rebuilds the derived tables (weight measurements and sleep sessions) from the messages. */
export function rebuildDerived(messages: Message[]): { measurements: Measurement[]; sleep: SleepSession[] } {
  const sorted = [...messages].sort((a, b) => a.timestamp - b.timestamp)
  const measurements = sorted.flatMap((message) => {
    if (message.kind !== 'weight') return []
    const grams = parseWeight(message.text)
    return grams === null ? [] : [{ id: message.id, messageId: message.id, grams, timestamp: message.timestamp }]
  })
  const sleep: SleepSession[] = []
  for (const message of sorted) {
    if (message.kind !== 'sleep') continue
    const action = getSleepAction(message.text)
    if (action === 'start') sleep.push({ id: message.id, startAt: message.timestamp, startMessageId: message.id })
    if (action === 'end') {
      const active = [...sleep].reverse().find((session) => !session.endAt)
      if (active) {
        active.endAt = message.timestamp
        active.endMessageId = message.id
      }
    }
  }
  return { measurements, sleep }
}
