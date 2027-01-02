import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { AuthFailure, type AuthFailureReason } from './types'
import type { AuthUser, DailyImage, DailyPrompt, ImageTheme, PullResult, SyncBackend, SyncCollection, SyncRecord } from './types'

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

const AUTH_REASONS: Record<string, AuthFailureReason> = {
  otp_disabled: 'noAccount', // sign-in link requested for an unknown email
  user_not_found: 'noAccount',
  invalid_credentials: 'wrongPassword',
  email_not_confirmed: 'notConfirmed',
  signup_disabled: 'registrationClosed',
  user_already_exists: 'accountExists',
  email_exists: 'accountExists',
  weak_password: 'weakPassword',
  over_email_send_rate_limit: 'tooManyAttempts',
  over_request_rate_limit: 'tooManyAttempts',
  email_address_invalid: 'invalidEmail',
}

function authError(error: { code?: string; message: string }) {
  const reason = error.code ? AUTH_REASONS[error.code] : undefined
  return reason ? new AuthFailure(reason, error.message) : error
}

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
      if (error) throw authError(error)
    },

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } })
      if (error) throw authError(error)
      // For an existing email the server answers with an empty user instead of an error.
      if (!data.session && data.user?.identities?.length === 0) throw new AuthFailure('accountExists', 'Account already exists')
      return data.session ? 'signedIn' : 'confirm'
    },

    async sendSignInLink(email) {
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl() } })
      if (error) throw authError(error)
    },

    async setPassword(password) {
      const { error } = await client.auth.updateUser({ password })
      if (error) throw authError(error)
    },

    async signOut() {
      const { error } = await client.auth.signOut()
      if (error) throw error
    },

    async deleteAccount() {
      const { error } = await client.rpc('delete_my_account')
      if (error) throw error
      // The server session died with the account; only the local copy is left to clear.
      await client.auth.signOut({ scope: 'local' })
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

    async getSearchPrompt() {
      const { data, error } = await client.from('open_call_prompts').select('prompt').maybeSingle()
      if (error) throw error
      return (data?.prompt as string | undefined) ?? ''
    },

    async saveSearchPrompt(prompt) {
      const userId = await requireUserId()
      const row = { prompt, updated_at: new Date().toISOString() }
      // Changed in place: the secret token of the row, which the cloud jobs read it by, stays the same.
      const { data, error } = await client.from('open_call_prompts').update(row).eq('user_id', userId).select('user_id')
      if (error) throw error
      if (data.length) return
      const { error: insertError } = await client.from('open_call_prompts').insert({ user_id: userId, ...row })
      if (insertError) throw insertError
    },

    async getImageThemes() {
      const { data, error } = await client.from('image_themes').select('id, name, prompt, avoid, character, rerun, step, step_day').order('id')
      if (error) throw error
      return (data ?? []).map((row) => ({ id: row.id as number, name: row.name as string, prompt: row.prompt as string, avoid: (row.avoid as string | null) ?? '', character: Boolean(row.character), rerun: (row.rerun as ImageTheme['rerun']) ?? null,
        step: (row.step as number | null) ?? 0, stepDay: (row.step_day as string | null) ?? null }))
    },

    async setImageFeedback(id, feedback, picture) {
      const { error } = await client.from('daily_images').update({ feedback, feedback_done: false, ...(picture === undefined ? {} : { feedback_image: picture }) }).eq('id', id)
      if (error) throw error
    },

    async saveImageTheme({ id, name, prompt, avoid, character }) {
      await requireUserId()
      const query = id === undefined ? client.from('image_themes').insert({ name, prompt, avoid, character }) : client.from('image_themes').update({ name, prompt, avoid, character }).eq('id', id)
      const { data, error } = await query.select('id').single()
      if (error) throw error
      return data.id as number
    },

    async deleteImageTheme(id) {
      const { error } = await client.from('image_themes').delete().eq('id', id)
      if (error) throw error
    },

    async getDailyPrompts() {
      const { data, error } = await client.from('daily_prompts').select('id, name, prompt, rerun').order('id')
      if (error) throw error
      return (data ?? []).map((row) => ({ id: row.id as number, name: row.name as string, prompt: row.prompt as string, rerun: (row.rerun as DailyPrompt['rerun']) ?? null }))
    },

    async askThemeRerun(id, ask) {
      const { error } = await client.rpc('ask_theme_rerun', { p_theme: id, p_ask: ask })
      if (error) throw error
    },

    async setThemeStep(id, step, day) {
      const { error } = await client.from('image_themes').update({ step, step_day: day }).eq('id', id)
      if (error) throw error
    },

    async askPromptRerun(id, ask) {
      const { error } = await client.rpc('ask_prompt_rerun', { p_prompt: id, p_ask: ask })
      if (error) throw error
    },

    async saveDailyPrompt({ id, name, prompt }) {
      await requireUserId()
      const query = id === undefined ? client.from('daily_prompts').insert({ name, prompt }) : client.from('daily_prompts').update({ name, prompt }).eq('id', id)
      const { data, error } = await query.select('id').single()
      if (error) throw error
      return data.id as number
    },

    async deleteDailyPrompt(id) {
      const { error } = await client.from('daily_prompts').delete().eq('id', id)
      if (error) throw error
    },

    async getPromptImages(prompt) {
      const { data, error } = await client.from('daily_prompt_images').select('id, name, mime, data').eq('prompt_id', prompt).order('id')
      if (error) throw error
      return (data ?? []).map((row) => ({ id: row.id as number, name: row.name as string, src: 'data:' + (row.mime as string) + ';base64,' + (row.data as string) }))
    },

    async addPromptImage(prompt, name, mime, data) {
      await requireUserId()
      const { error } = await client.from('daily_prompt_images').insert({ prompt_id: prompt, name, mime, data })
      if (error) throw error
    },

    async deletePromptImage(id) {
      const { error } = await client.from('daily_prompt_images').delete().eq('id', id)
      if (error) throw error
    },

    async getPromptResultsBetween(from, to) {
      const { data, error } = await client.from('daily_prompt_results').select('prompt_id, result, day').gte('day', from).lt('day', to).order('day')
      if (error) throw error
      return (data ?? []).map((row) => ({ prompt: row.prompt_id as number, result: row.result as string, day: row.day as string }))
    },

    async getPromptResults(day) {
      const { data, error } = await client.from('daily_prompt_results').select('prompt_id, result').eq('day', day)
      if (error) throw error
      return (data ?? []).map((row) => ({ prompt: row.prompt_id as number, result: row.result as string }))
    },

    async getGallery() {
      const { data, error } = await client.from('pictures').select('id, day, theme_id, source, label, prompt, kept, outside').not('data', 'is', null)
        .order('position', { ascending: true, nullsFirst: true }).order('day', { ascending: false }).order('id', { ascending: false })
      if (error) throw error
      return (data ?? []).map((row) => ({ id: row.id as number, day: row.day as string, theme: (row.theme_id as number | null) ?? null,
        source: row.source as DailyImage['source'], label: (row.label as string | null) ?? '', prompt: row.prompt as string, kept: Boolean(row.kept), outside: Boolean(row.outside) }))
    },

    async keepAsReference(id, theme, role) {
      const { error } = await client.rpc('keep_as_reference', { p_image: id, p_theme: theme, p_role: role })
      if (error) throw error
    },

    async getGalleryImage(id) {
      const { data, error } = await client.from('daily_images').select('mime, data').eq('id', id).single()
      if (error) throw error
      return `data:${data.mime as string};base64,${data.data as string}`
    },

    async orderPictures(theme, ids) {
      const { error } = await client.rpc('order_pictures', { p_theme: theme, p_ids: ids })
      if (error) throw error
    },

    async deleteGalleryImage(id) {
      const { error } = await client.from('daily_images').delete().eq('id', id)
      if (error) throw error
    },

    async getDailyImages(day) {
      const { data, error } = await client.from('pictures').select('id, kept, feedback, feedback_done, feedback_image, theme_id, source, label, prompt, mime, data').eq('day', day).eq('outside', false).order('rank')
      if (error) throw error
      return (data ?? []).map((row) => ({
        id: row.id as number,
        kept: Boolean(row.kept),
        feedback: (row.feedback as string | null) ?? '',
        feedbackDone: Boolean(row.feedback_done),
        feedbackImage: (row.feedback_image as string | null) ?? '',
        theme: (row.theme_id as number | null) ?? null,
        source: row.source as DailyImage['source'],
        label: (row.label as string | null) ?? '',
        prompt: row.prompt as string,
        src: row.data && row.mime ? `data:${row.mime as string};base64,${row.data as string}` : undefined,
      }))
    },

    async getImageReferences(theme) {
      const { data, error } = await client.from('image_references').select('id, name, role, mime, data').eq('theme_id', theme).order('id')
      if (error) throw error
      return (data ?? []).map((row) => ({ id: row.id as number, name: row.name as string, role: (row.role as string | null) ?? '', src: `data:${row.mime as string};base64,${row.data as string}` }))
    },

    async addImageReference(theme, name, mime, data) {
      await requireUserId()
      const { error } = await client.from('image_references').insert({ theme_id: theme, name, mime, data })
      if (error) throw error
    },

    async setReferenceRole(id, role) {
      const { error } = await client.from('image_references').update({ role }).eq('id', id)
      if (error) throw error
    },

    async deleteImageReference(id) {
      const { error } = await client.from('image_references').delete().eq('id', id)
      if (error) throw error
    },

    async replaceApplications(items) {
      const { error } = await client.rpc('replace_my_applications', { p_items: items })
      if (error) throw error
    },

    async replaceOpenCall(date, reason) {
      const userId = await requireUserId()
      // The request stays in the cloud, where the search reads it, with or without a quick start below.
      const { error } = await client.from('open_call_replacements').insert({ user_id: userId, day: date, reason })
      if (error) throw error
      const started = await client.functions.invoke('replace-open-call', { body: { date } }).catch(() => ({ error: true }))
      return !started.error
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
