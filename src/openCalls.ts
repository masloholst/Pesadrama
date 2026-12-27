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
  /** She asked for another one instead; kept so the search never offers it again. */
  replaced?: boolean
}

const text = (value: unknown) => typeof value === 'string' && value.trim() !== ''
const optional = (value: unknown) => value === undefined || typeof value === 'string'

export function isOpenCall(item: unknown): item is OpenCall {
  const value = item as Partial<OpenCall> | null
  return Boolean(value) && typeof value!.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value!.date) && text(value!.title) &&
    typeof value!.url === 'string' && /^https?:\/\//.test(value!.url) &&
    [value!.organizer, value!.deadline, value!.fee, value!.location, value!.note].every(optional) &&
    (value!.replaced === undefined || typeof value!.replaced === 'boolean')
}

/** The page of the daily search in Claude, where Run now starts it at once. */
export const SEARCH_PAGE = 'https://claude.ai/code/routines/trig_019cjLFXPPomkXBCEqu6ab7M'

/** The flow thing of the open call of a day. */
export const openCallId = (date: string) => `open-call-${date}`

/** The call shown for a day: the latest one found for it that was not replaced. */
export const openCallOn = (calls: OpenCall[], day: string) => calls.filter((call) => call.date === day && !call.replaced).at(-1)

/** open-calls.json on the site; it is not stored offline, so a new one shows as soon as it is published.
 * While `watching`, it is read again every half minute. */
export function useOpenCalls(watching = false) {
  const [calls, setCalls] = useState<OpenCall[]>([])
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!watching) return
    const timer = window.setInterval(() => setRound((value) => value + 1), 30_000)
    return () => window.clearInterval(timer)
  }, [watching])
  useEffect(() => {
    let live = true
    fetch(`${import.meta.env.BASE_URL}open-calls.json`, { cache: 'no-cache' })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown) => { if (live && Array.isArray(data)) setCalls(data.filter(isOpenCall)) })
      .catch(() => undefined)
    return () => { live = false }
  }, [round])
  return calls
}
