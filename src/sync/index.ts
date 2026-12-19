import { isPreview } from '../preview'
import { createSupabaseBackend } from './supabaseBackend'
import type { SyncBackend } from './types'

/**
 * Picks the cloud backend from build-time configuration.
 * Without configuration the app is local-only: no account UI, nothing leaves the device.
 * A future self-hosted API would be selected here (e.g. by VITE_API_URL).
 */
function createBackend(): SyncBackend | null {
  if (isPreview) return null
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && anonKey) return createSupabaseBackend(url, anonKey)
  return null
}

export const syncBackend = createBackend()
