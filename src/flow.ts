import { lastOccurrence } from './tasks'
import type { DiaryEntry, FlowDaily, FlowThing } from './types'

/** Things saved before they could be undone were all done. */
export const isFlowDone = (thing: FlowThing) => thing.done !== false

/** A repeating thing shows on the days of its schedule (every day when it has none), from `since` on. */
export function occursOn({ schedule, since }: FlowDaily, day: string) {
  if (schedule?.kind === 'once') return schedule.date === day
  return day >= since && lastOccurrence(schedule ?? { kind: 'daily' }, day) === day
}

/**
 * The things of a day in their order: its own ones and the repeating ones that fall on it.
 * A repeating thing is stored with the day only once it is done there.
 */
export function flowOn(day: string, entry: DiaryEntry | undefined, repeating: FlowDaily[]): FlowThing[] {
  const stored = entry?.flow ?? []
  const things = [...stored.filter((thing) => !repeating.some((item) => item.id === thing.id) || isFlowDone(thing)),
    ...repeating.filter((item) => occursOn(item, day) && !stored.some((thing) => thing.id === item.id)).map(({ id, name }) => ({ id, name, done: false }))]
  const order = entry?.flowOrder ?? []
  const rank = (id: string) => { const index = order.indexOf(id); return index < 0 ? order.length : index }
  return things.map((thing, index) => ({ thing, index })).sort((a, b) => rank(a.thing.id) - rank(b.thing.id) || a.index - b.index).map(({ thing }) => thing)
}

/** The order after `id` is dropped before `before` (or at the end of its column when null). */
export function dropOrder(ids: string[], id: string, before: string | null, columnLast: string | null) {
  const rest = ids.filter((item) => item !== id)
  const at = before !== null ? rest.indexOf(before) : columnLast !== null ? rest.indexOf(columnLast) + 1 : rest.length
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}
