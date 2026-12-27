import { useEffect, useState } from 'react'

/** An open call found by the daily search, for the day it was found. */
export interface OpenCall {
  /** YYYY-MM-DD. */
  date: string
  title: string
  url: string
  organizer?: string
  deadline?: string
  fee?: string
  location?: string
  /** Why it fits. */
  note?: string
}

const text = (value: unknown) => typeof value === 'string' && value.trim() !== ''
const optional = (value: unknown) => value === undefined || typeof value === 'string'

export function isOpenCall(item: unknown): item is OpenCall {
  const value = item as Partial<OpenCall> | null
  return Boolean(value) && typeof value!.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value!.date) && text(value!.title) &&
    typeof value!.url === 'string' && /^https?:\/\//.test(value!.url) &&
    [value!.organizer, value!.deadline, value!.fee, value!.location, value!.note].every(optional)
}

/** The flow thing of the open call of a day. */
export const openCallId = (date: string) => `open-call-${date}`

/** open-calls.json on the site; it is not stored offline, so a new one shows as soon as it is published. */
export function useOpenCalls() {
  const [calls, setCalls] = useState<OpenCall[]>([])
  useEffect(() => {
    let live = true
    fetch(`${import.meta.env.BASE_URL}open-calls.json`, { cache: 'no-cache' })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown) => { if (live && Array.isArray(data)) setCalls(data.filter(isOpenCall)) })
      .catch(() => undefined)
    return () => { live = false }
  }, [])
  return calls
}
