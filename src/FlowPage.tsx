import { useState } from 'react'
import { Check, ChevronLeft, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { askConfirm } from './dialogStore'
import { dayKey, dayLabel, daysBefore, RECENT_DAYS } from './period'
import type { DiaryEntry, DoneTask, FlowItem } from './types'

const NAME_LIMIT = 100

interface Props {
  items: FlowItem[]
  entries: DiaryEntry[]
  today: Date
  language: string
  onItems: (items: FlowItem[]) => Promise<void>
  onDone: (day: string, done: DoneTask[]) => Promise<void>
  onBack: () => void
}

/** Small things to do every day, in two columns for each day: not done and done. */
export function FlowPage({ items, entries, today, language, onItems, onDone, onBack }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const days = Array.from({ length: RECENT_DAYS }, (_, index) => daysBefore(today, index))
  const doneOn = (day: string) => entries.find((entry) => entry.id === day)?.flow ?? []

  const add = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    await onItems([...items, { id: crypto.randomUUID(), name: trimmed, since: dayKey(today) }])
    setName('')
  }
  const remove = async (item: FlowItem) => {
    if (await askConfirm(t('deleteFlowConfirm', { name: item.name }), t('delete'))) await onItems(items.filter((other) => other.id !== item.id))
  }

  return <section className="page-section flow-page">
    <div className="page-heading"><div><p className="eyebrow">PESADRAMA</p><h1>{t('flow')}</h1></div></div>
    <div className="setting-card">
      <p className="privacy-note">{t('flowHelp')}</p>
      <form className="flow-add" onSubmit={(event) => { event.preventDefault(); void add() }}>
        <input value={name} maxLength={NAME_LIMIT} placeholder={t('flowPlaceholder')} aria-label={t('flowPlaceholder')} onChange={(event) => setName(event.target.value)} />
        <button className="button primary" aria-label={t('add')} disabled={!name.trim()}><Plus size={20} /></button>
      </form>
      {items.length > 0 && <ul className="flow-items">{items.map((item) => <li key={item.id}>
        <span>{item.name}</span>
        <button type="button" aria-label={`${t('delete')} ${item.name}`} onClick={() => void remove(item)}><Trash2 /></button>
      </li>)}</ul>}
    </div>
    {items.length > 0 && days.map((day) => {
      const done = doneOn(day)
      const open = items.filter((item) => item.since <= day && !done.some((task) => task.id === item.id))
      if (!open.length && !done.length) return null
      return <div key={day} className="setting-card flow-day">
        <h2>{day === dayKey(today) ? `${t('today')} · ` : ''}{dayLabel(day, language, today)}</h2>
        <div className="flow-columns">
          <div><h3>{t('notDone')}</h3>{open.map((item) => <button type="button" key={item.id} className="flow-chip"
            onClick={() => void onDone(day, [...done, { id: item.id, name: item.name }])}>{item.name}</button>)}</div>
          <div><h3>{t('done')}</h3>{done.map((task) => <button type="button" key={task.id} className="flow-chip done"
            onClick={() => void onDone(day, done.filter((other) => other.id !== task.id))}><Check aria-hidden="true" />{task.name}</button>)}</div>
        </div>
      </div>
    })}
    <button className="button secondary back-button" onClick={onBack}><ChevronLeft size={16} />{t('settings')}</button>
  </section>
}
