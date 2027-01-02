/**
 * Boundary between the app and any cloud backend.
 *
 * The app only talks to `SyncBackend`. Supabase is the first implementation
 * (`supabaseBackend.ts`); a self-hosted HTTP API can replace it by implementing
 * the same interface — no screen or sync-engine code has to change.
 *
 * Wire model: every synced record is a document `{ collection, id, data, changedAt, deleted }`.
 * - `changedAt` is the client time (ms) of the change; conflicts resolve last-write-wins on it.
 * - Deletions are tombstones (`deleted: true`, `data: null`) so other devices learn about them.
 * - Derived data (weight measurements, sleep sessions, tag usage counts) is never synced:
 *   every device rebuilds it from messages.
 */

export type SyncCollection = 'messages' | 'tags' | 'settings' | 'diary'

export interface SyncRecord {
  collection: SyncCollection
  id: string
  data: unknown | null
  changedAt: number
  deleted: boolean
}

export interface PullResult {
  records: SyncRecord[]
  /** Opaque position to resume from next time; only the backend understands it. */
  cursor: string | null
}

export interface AuthUser {
  id: string
  email: string | null
}

export type AuthFailureReason = 'registrationClosed' | 'noAccount' | 'wrongPassword' | 'notConfirmed' | 'accountExists' | 'weakPassword' | 'tooManyAttempts' | 'invalidEmail'

/** Expected sign-in problem; the UI shows a translated text for `reason`. */
export class AuthFailure extends Error {
  readonly reason: AuthFailureReason

  constructor(reason: AuthFailureReason, message: string) {
    super(message)
    this.reason = reason
  }
}

export interface SyncBackend {
  /** Human-readable name for diagnostics. */
  readonly name: string
  /** Calls `listener` with the current user right away, then on every sign-in/sign-out. */
  onAuthChange(listener: (user: AuthUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  /** Creates an account. Resolves to 'confirm' when the email address must be confirmed first. */
  signUp(email: string, password: string): Promise<'signedIn' | 'confirm'>
  /** Emails a link that signs in without a password (also the way back in after forgetting it). */
  sendSignInLink(email: string): Promise<void>
  /** Sets a new password for the signed-in user. */
  setPassword(password: string): Promise<void>
  signOut(): Promise<void>
  /** Permanently deletes the signed-in account and everything stored for it on the server. */
  deleteAccount(): Promise<void>
  /** Upserts records for the signed-in user. The server keeps the copy with the newest `changedAt`. */
  push(records: SyncRecord[]): Promise<void>
  /** Returns records changed since `cursor` (all records when `cursor` is null). */
  pull(cursor: string | null): Promise<PullResult>
  /** Extra instructions for the daily open-call search; empty when none are saved. */
  getSearchPrompt(): Promise<string>
  saveSearchPrompt(prompt: string): Promise<void>
  /** Her themes of the image of the day, oldest first; each makes its own pictures every morning. */
  getImageThemes(): Promise<ImageTheme[]>
  /** Adds a theme (no id) or changes one; returns its id. */
  saveImageTheme(theme: { id?: number; name: string; prompt: string; avoid: string; character: boolean }): Promise<number>
  /** Her note under a made picture; the morning task takes it into account. */
  setImageFeedback(id: number, feedback: string, picture?: string): Promise<void>
  deleteImageTheme(id: number): Promise<void>
  /** Her daily prompts: what the cloud looks for or does every morning. */
  getDailyPrompts(): Promise<DailyPrompt[]>
  /** Adds a prompt (no id) or changes one; returns its id. */
  saveDailyPrompt(item: { id?: number; name: string; prompt: string }): Promise<number>
  deleteDailyPrompt(id: number): Promise<void>
  /** Asks her computer to do a prompt again today (or takes the ask back). */
  askPromptRerun(id: number, ask: boolean): Promise<void>
  /** Asks her computer to make a theme's picture again now (or takes the ask back). */
  askThemeRerun(id: number, ask: boolean): Promise<void>
  /** Moves a theme to this step of the way to a finished painting; day is when it was done (null when set by hand). */
  setThemeStep(id: number, step: number, day: string | null): Promise<void>
  /** Screenshots she added to a prompt, oldest first; the morning task looks at them. */
  getPromptImages(prompt: number): Promise<PromptImage[]>
  addPromptImage(prompt: number, name: string, mime: string, data: string): Promise<void>
  deletePromptImage(id: number): Promise<void>
  /** The answers the cloud saved for a day. */
  getPromptResults(day: string): Promise<PromptResult[]>
  /** The answers of the days from `from` up to (not including) `to`, oldest first. */
  getPromptResultsBetween(from: string, to: string): Promise<(PromptResult & { day: string })[]>
  /** Every picture made so far (not the prompts), newest first, without the picture itself. */
  getGallery(): Promise<GalleryItem[]>
  /** One picture of the gallery, as a data: URL. */
  getGalleryImage(id: number): Promise<string>
  deleteGalleryImage(id: number): Promise<void>
  /** Puts these gallery pictures into a theme, in this order. */
  orderPictures(theme: number, ids: number[]): Promise<void>
  /** Copies a gallery picture into a theme's references and keeps it. */
  keepAsReference(id: number, theme: number, role: string): Promise<void>
  /** The private pictures made for a day, in source order. */
  getDailyImages(day: string): Promise<DailyImage[]>
  /** Her private reference pictures of one theme, oldest first. */
  getImageReferences(theme: number): Promise<ImageReference[]>
  addImageReference(theme: number, name: string, mime: string, data: string): Promise<void>
  deleteImageReference(id: number): Promise<void>
  setReferenceRole(id: number, role: string): Promise<void>
  /** Asks the search for another call that day, saying why this one did not fit.
   * True when the search was started; false when it is saved and starts at the next run. */
  replaceOpenCall(date: string, reason: string): Promise<boolean>
  /** Puts her whole list of applications in the cloud, where the morning searches read it to avoid repeats. */
  replaceApplications(items: { id: string; day: string; title: string; url: string; works: string; status: string }[]): Promise<void>
}

export interface DailyPrompt { id: number; name: string; prompt: string; /** Asked to be done again today, and whether her computer is doing it. */ rerun?: 'asked' | 'running' | null }
export interface PromptImage { id: number; name: string; /** A data: URL. */ src: string }
export interface PromptResult { prompt: number; result: string }
/** A theme makes pictures every day; a character (character true) makes none, but its lore (prompt) and references go into every picture. */
export interface ImageTheme { id: number; name: string; prompt: string; avoid: string; character: boolean; /** Asked to be made again now on her computer, and whether it is being made. */ rerun?: 'asked' | 'running' | null
  /** Steps done of the 9 on the way to a finished painting, and the day the last one was done. */
  step?: number; stepDay?: string | null }

export interface ImageReference { id: number; name: string; /** What it is for, such as background or colour; empty for the whole look. */ role: string; /** A data: URL. */ src: string }

export interface GalleryItem { id: number; day: string; theme: number | null; source: DailyImage['source']; label?: string; prompt: string; /** Made a reference, so it is not removed after a week. */ kept: boolean; /** Brought from outside (ChatGPT), not made for a day. */ outside?: boolean }

export interface DailyImage {
  id: number
  /** Made a reference, so it is not deleted after a week. */
  kept: boolean
  feedback: string
  /** The note has been taken into account. */
  feedbackDone: boolean
  /** A picture she added to the note, as a data: URL, or empty. */
  feedbackImage: string
  /** The theme it was made for. */
  theme: number | null
  source: 'home' | 'cloud' | 'cloud2' | 'web'
  /** The name of the program that made it, from the cloud; empty when unknown. */
  label?: string
  prompt: string
  /** A data: URL; absent when only a prompt was made. */
  src?: string
}

/** A local change waiting to be pushed. Deletions are detected by the record being absent locally. */
export interface PendingChange {
  key: string
  collection: SyncCollection
  id: string
  changedAt: number
}

export interface SyncState {
  id: 'main'
  /** Account the local data belongs to; null/undefined before the first sign-in on this device. */
  userId?: string | null
  cursor?: string | null
  lastSyncedAt?: number
}

export const pendingKey = (collection: SyncCollection, id: string) => `${collection}:${id}`
