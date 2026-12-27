import { useState } from 'react'
import { Check, Plus, Repeat, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Calendar } from './Calendar'
import { askConfirm } from './dialogStore'
import { dayKey, dayLabel } from './period'
import { useSavedView } from './viewMemory'
import type { DiaryEntry, FlowDaily, FlowThing } from './types'

const NAME_LIMIT = 100

interface Props {
  entries: DiaryEntry[]
  daily: FlowDaily[]
  today: Date
  language: string
  onChange: (day: string, things: FlowThing[]) => Promise<void>
  onDaily: (daily: FlowDaily[]) => Promise<void>
}

/** Small things for each day, added with the + of the day, in two columns: not done and done. A tap moves a thing. */
export function FlowPage({ entries, daily, today, language, onChange, onDaily }: Props) {
  const { t } = useTranslation()
  // Today is chosen whenever the page opens.
  const [chosen, setChosen] = useState(() => dayKey(today))
  const [adding, setAdding] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [everyDay, setEveryDay] = useSavedView('flow-every-day', false)
  const marked = new Set(entries.filter((entry) => entry.flow?.length).map((entry) => entry.id))
  // Things saved before they could be undone were all done.
  const isDone = (thing: FlowThing) => thing.done !== false
  const storedOn = (day: string) => entries.find((entry) => entry.id === day)?.flow ?? []
  const isDaily = (id: string) => daily.some((item) => item.id === id)
  /** The things of the day, then the every-day ones it does not have yet, not done. */
  const thingsOn = (day: string) => {
    const stored = storedOn(day)
    return [...stored, ...daily.filter((item) => item.since <= day && !stored.some((thing) => thing.id === item.id)).map(({ id, name }) => ({ id, name, done: false }))]
  }

  const add = async (day: string) => {
    const trimmed = name.trim()
    if (trimmed && everyDay) await onDaily([...daily, { id: crypto.randomUUID(), name: trimmed, since: day }])
    else if (trimmed) await onChange(day, [...storedOn(day), { id: crypto.randomUUID(), name: trimmed, done: false }])
    setName('')
    setAdding(null)
  }
  const toggle = (day: string, thing: FlowThing) => {
    const others = storedOn(day).filter((other) => other.id !== thing.id)
    // An every-day thing is kept by the day only while it is done there.
    if (isDone(thing)) void onChange(day, isDaily(thing.id) ? others : storedOn(day).map((other) => other.id === thing.id ? { ...other, done: false } : other))
    else void onChange(day, isDaily(thing.id) ? [...others, { ...thing, done: true }] : storedOn(day).map((other) => other.id === thing.id ? { ...other, done: true } : other))
  }
  const remove = async (day: string, thing: FlowThing) => {
    if (!isDaily(thing.id)) return onChange(day, storedOn(day).filter((other) => other.id !== thing.id))
    if (await askConfirm(t('deleteDailyConfirm', { name: thing.name }), t('delete'))) await onDaily(daily.filter((item) => item.id !== thing.id))
  }

  const chip = (day: string, thing: FlowThing) => <div key={thing.id} className={`flow-chip ${isDone(thing) ? 'done' : ''}`}>
    <button type="button" onClick={() => toggle(day, thing)}>{isDone(thing) && <Check aria-hidden="true" />}{thing.name}{isDaily(thing.id) && <Repeat className="flow-daily" aria-label={t('everyDay')} />}</button>
    <button type="button" className="flow-remove" aria-label={`${t('delete')} ${thing.name}`} onClick={() => void remove(day, thing)}><X aria-hidden="true" /></button>
  </div>

  return <section className="page-section flow-page">
    <Calendar title={t('flow')} selected={chosen} dates={{ from: chosen, to: chosen }} marked={marked} language={language}
      onPick={(day) => { setChosen(day); setAdding(null) }} />
    {[chosen].map((day) => {
      const things = thingsOn(day)
      return <div key={day} className="flow-day">
        <header>
          <h2>{day === dayKey(today) ? `${t('today')} · ` : ''}{dayLabel(day, language, today)}</h2>
          <button type="button" className="flow-plus" aria-label={t('addFlow')} aria-expanded={adding === day} onClick={() => { setName(''); setAdding(adding === day ? null : day) }}><Plus aria-hidden="true" /></button>
        </header>
        {adding === day && <form className="flow-add" onSubmit={(event) => { event.preventDefault(); void add(day) }}>
          <input autoFocus value={name} maxLength={NAME_LIMIT} placeholder={t('flowPlaceholder')} aria-label={t('flowPlaceholder')} onChange={(event) => setName(event.target.value)} />
          <button className="button primary" disabled={!name.trim()}>{t('add')}</button>
          <label className="flow-switch"><input type="checkbox" role="switch" checked={everyDay} onChange={(event) => setEveryDay(event.target.checked)} /><span aria-hidden="true" />{t('everyDay')}</label>
        </form>}
        {things.length > 0 && <div className="flow-columns">
          <div><h3>{t('notDone')}</h3>{things.filter((thing) => !isDone(thing)).map((thing) => chip(day, thing))}</div>
          <div><h3>{t('done')}</h3>{things.filter(isDone).map((thing) => chip(day, thing))}</div>
        </div>}
      </div>
    })}
  </section>
}
