import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { AuthUser, PullResult, SyncBackend, SyncCollection, SyncRecord } from './types'

// The only file that knows about Supabase. Table and policies: supabase/migrations/001_journal_records.sql.

const TABLE = 'journal_records'
const PAGE_SIZE = 1000
const PUSH_CHUNK = 500
/** Re-read a few seconds before the cursor: rows committed out of order are not missed; merging is idempotent. */
const PULL_OVERLAP_MS = 5000

interface Row {
  user_id: string
  collection: SyncCollection
  id: string
  data: unknown | null
  deleted: boolean
  changed_at: number
  server_updated_at: string
}

const toAuthUser = (user: User | null | undefined): AuthUser | null => user ? { id: user.id, email: user.email ?? null } : null

/** Where email links return to; must be listed in the project's redirect URLs. */
const appUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href

export function createSupabaseBackend(url: string, anonKey: string): SyncBackend {
  const client: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })

  const requireUserId = async () => {
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    const id = data.session?.user.id
    if (!id) throw new Error('Not signed in')
    return id
  }

  return {
    name: 'supabase',

    onAuthChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => listener(toAuthUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },

    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password })
      if (error) throw error
    },

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } })
      if (error) throw error
      return data.session ? 'signedIn' : 'confirm'
    },

    async sendSignInLink(email) {
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl() } })
      if (error) throw error
    },

    async setPassword(password) {
      const { error } = await client.auth.updateUser({ password })
      if (error) throw error
    },

    async signOut() {
      const { error } = await client.auth.signOut()
      if (error) throw error
    },

    async push(records) {
      if (!records.length) return
      const userId = await requireUserId()
      for (let index = 0; index < records.length; index += PUSH_CHUNK) {
        const rows = records.slice(index, index + PUSH_CHUNK).map((record) => ({
          user_id: userId,
          collection: record.collection,
          id: record.id,
          data: record.deleted ? null : record.data,
          deleted: record.deleted,
          changed_at: record.changedAt,
        }))
        const { error } = await client.from(TABLE).upsert(rows, { onConflict: 'user_id,collection,id' })
        if (error) throw error
      }
    },

    async pull(cursor): Promise<PullResult> {
      const since = cursor ? new Date(new Date(cursor).getTime() - PULL_OVERLAP_MS).toISOString() : null
      const records: SyncRecord[] = []
      let latest = cursor
      for (let offset = 0; ; offset += PAGE_SIZE) {
        let query = client.from(TABLE)
          .select('collection, id, data, deleted, changed_at, server_updated_at')
          .order('server_updated_at', { ascending: true })
          .order('collection', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1)
        if (since) query = query.gt('server_updated_at', since)
        const { data, error } = await query
        if (error) throw error
        const rows = (data ?? []) as Omit<Row, 'user_id'>[]
        for (const row of rows) {
          records.push({ collection: row.collection, id: row.id, data: row.data, deleted: row.deleted, changedAt: Number(row.changed_at) })
          if (!latest || Date.parse(row.server_updated_at) > Date.parse(latest)) latest = row.server_updated_at
        }
        if (rows.length < PAGE_SIZE) break
      }
      return { records, cursor: latest ?? null }
    },
  }
}
