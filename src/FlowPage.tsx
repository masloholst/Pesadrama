import { useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { diaryDays } from './diary'
import { dayKey, dayLabel, type Period } from './period'
import { PeriodPicker } from './PeriodPicker'
import { useSavedView } from './viewMemory'
import type { DiaryEntry, FlowThing } from './types'

const NAME_LIMIT = 100

interface Props {
  entries: DiaryEntry[]
  today: Date
  language: string
  onChange: (day: string, things: FlowThing[]) => Promise<void>
}

/** Small things for each day, added with the + of the day, in two columns: not done and done. A tap moves a thing. */
export function FlowPage({ entries, today, language, onChange }: Props) {
  const { t } = useTranslation()
  const [period, setPeriod] = useSavedView<Period>('flow-period', { kind: 'week' })
  const [adding, setAdding] = useState<string | null>(null)
  const [name, setName] = useState('')
  // The same days as in the diary, newest first.
  const days = diaryDays(entries.filter((entry) => entry.flow?.length), today, period).reverse()
  // Things saved before they could be undone were all done.
  const isDone = (thing: FlowThing) => thing.done !== false
  const thingsOn = (day: string) => entries.find((entry) => entry.id === day)?.flow ?? []

  const add = async (day: string) => {
    const trimmed = name.trim()
    if (trimmed) await onChange(day, [...thingsOn(day), { id: crypto.randomUUID(), name: trimmed, done: false }])
    setName('')
    setAdding(null)
  }
  const toggle = (day: string, id: string) => void onChange(day, thingsOn(day).map((thing) => thing.id === id ? { ...thing, done: !isDone(thing) } : thing))
  const remove = (day: string, id: string) => void onChange(day, thingsOn(day).filter((thing) => thing.id !== id))

  const chip = (day: string, thing: FlowThing) => <div key={thing.id} className={`flow-chip ${isDone(thing) ? 'done' : ''}`}>
    <button type="button" onClick={() => toggle(day, thing.id)}>{isDone(thing) && <Check aria-hidden="true" />}{thing.name}</button>
    <button type="button" className="flow-remove" aria-label={`${t('delete')} ${thing.name}`} onClick={() => remove(day, thing.id)}><X aria-hidden="true" /></button>
  </div>

  return <section className="page-section flow-page">
    <PeriodPicker name="flow" period={period} today={today} language={language} onChange={setPeriod} />
    {days.map((day) => {
      const things = thingsOn(day)
      return <div key={day} className="flow-day">
        <header>
          <h2>{day === dayKey(today) ? `${t('today')} · ` : ''}{dayLabel(day, language, today)}</h2>
          <button type="button" className="flow-plus" aria-label={t('addFlow')} aria-expanded={adding === day} onClick={() => { setName(''); setAdding(adding === day ? null : day) }}><Plus aria-hidden="true" /></button>
        </header>
        {adding === day && <form className="flow-add" onSubmit={(event) => { event.preventDefault(); void add(day) }}>
          <input autoFocus value={name} maxLength={NAME_LIMIT} placeholder={t('flowPlaceholder')} aria-label={t('flowPlaceholder')} onChange={(event) => setName(event.target.value)} />
          <button className="button primary" disabled={!name.trim()}>{t('add')}</button>
        </form>}
        {things.length > 0 && <div className="flow-columns">
          <div><h3>{t('notDone')}</h3>{things.filter((thing) => !isDone(thing)).map((thing) => chip(day, thing))}</div>
          <div><h3>{t('done')}</h3>{things.filter(isDone).map((thing) => chip(day, thing))}</div>
        </div>}
      </div>
    })}
  </section>
}
