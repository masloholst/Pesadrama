export type EntryKind = 'weight' | 'food' | 'drink' | 'sleep' | 'note'
export type Language = 'ru' | 'es' | 'en'
export type Theme = 'light' | 'dark' | 'system'

export interface Message {
  id: string
  text: string
  kind: EntryKind
  timestamp: number
  tagIds: string[]
  createdAt: number
  updatedAt: number
}

export interface Measurement {
  id: string
  messageId: string
  grams: number
  timestamp: number
}

/** Weekdays and months count from 0 (Sunday, January), as in Date. */
export type TaskSchedule =
  | { kind: 'daily' }
  | { kind: 'weekly'; weekday: number }
  | { kind: 'monthly'; day: number }
  | { kind: 'yearly'; month: number; day: number }
  | { kind: 'once'; date: string }
  /**
   * Medicine or vitamins: from `start` for `days` days, every `every` days, `perDay` times on each of them,
   * the first at `time` (HH:MM) and the next ones `hours` apart.
   */
  | { kind: 'course'; start: string; days: number; every: number; perDay: number; time?: string; hours?: number }

export interface Tag {
  id: string
  name: string
  color: string
  /** 'diary' tags and 'task's are shown only in the diary, all others only in the journal. */
  category: EntryKind | 'custom' | 'diary' | 'task'
  /** Only for tasks; `since` is the day the schedule was set, so that earlier dates do not count. */
  task?: { schedule: TaskSchedule; since: string }
  unit?: string
  pinned?: boolean
  sortOrder?: number
  usageCount: number
}

export interface SleepSession {
  id: string
  startAt: number
  endAt?: number
  startMessageId: string
  endMessageId?: string
}

export interface DoneTask { id: string; name: string }

/** A small thing in the Flow; stored with the day it is for. */
export interface FlowThing { id: string; name: string; done?: boolean }

/** A small thing in the Flow on the days of `schedule` (every day without one) from `since` on; a day keeps it only once it is done. */
export interface FlowDaily { id: string; name: string; since: string; schedule?: TaskSchedule }

/** Applied, then answered (a reply that is not a decision yet), rejected or accepted. */
export type ApplicationStatus = 'applied' | 'answered' | 'rejected' | 'accepted' | 'expired'

/** An open call she applied to. */
export interface Application {
  id: string
  /** The day she applied, YYYY-MM-DD. */
  day: string
  title: string
  url?: string
  organizer?: string
  deadline?: string
  /** The names of the works she sent. */
  works?: string[]
  status: ApplicationStatus
  /** The day the status last changed. */
  statusDay?: string
}

export interface DiaryEntry {
  /** The day, YYYY-MM-DD. */
  id: string
  lines: string[]
  /** Tasks done that day, with the names they had then. */
  tasks?: DoneTask[]
  /** Small things of the Flow for that day. */
  flow?: FlowThing[]
  /** The order the things of the Flow were put in on that day. */
  flowOrder?: string[]
}

/** Past years shown under every diary date from the start. */
export type DiaryYears = number[] | 'all'

export type GoalDirection = 'lose' | 'gain' | 'maintain'

export interface GoalSettings {
  enabled: boolean
  visible: boolean
  startDate: string
  startGrams: number
  endDate: string
  endGrams: number
  paused: boolean
  direction?: GoalDirection
  dailyStepGrams?: number
  /** Earlier plans, oldest first, so that past days keep the goal they had. */
  past?: Pick<GoalSettings, 'startDate' | 'startGrams' | 'endGrams' | 'direction' | 'dailyStepGrams'>[]
}

export interface LaterItem { id: string; day: string; title: string; text: string }
/** A daily answer she looked at and let pass: not done, but not offered again. */
export interface SeenItem { id: string; day: string; title: string; url: string }

export interface AppSettings {
  language: Language
  theme: Theme
  dayStart: string
  diaryYears?: DiaryYears
  flowDaily?: FlowDaily[]
  applications?: Application[]
  /** Names of her works offered when she says what she sent; kept even when an application is deleted. */
  savedWorks?: string[]
  /** Daily answers she put aside to come back to. */
  later?: LaterItem[]
  /** Daily answers she only looked at (ignored). */
  seen?: SeenItem[]
  unit: 'kg' | 'lb'
  onboardingComplete: boolean
  defaultsVersion?: number
  goal: GoalSettings
}
