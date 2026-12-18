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

export type SyncCollection = 'messages' | 'tags' | 'settings'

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

/** Version of the privacy policy the user agreed to. Change it whenever the policy changes materially. */
export const POLICY_VERSION = '2026-12-18'

/** Proof of agreement, stored with the account. */
export interface Consent {
  policyVersion: string
  agreedAt: string
}

export type AuthFailureReason = 'noAccount' | 'wrongPassword' | 'notConfirmed' | 'accountExists' | 'weakPassword' | 'tooManyAttempts' | 'invalidEmail'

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
  signUp(email: string, password: string, consent: Consent): Promise<'signedIn' | 'confirm'>
  /** Whether Google sign-in is switched on for this backend. */
  isGoogleAvailable(): Promise<boolean>
  /** Leaves the page for Google; the user returns signed in. Creates the account if needed. */
  signInWithGoogle(consent: Consent): Promise<void>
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
