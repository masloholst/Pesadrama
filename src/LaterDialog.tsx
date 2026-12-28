import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { Answer } from './DailyPrompts'
import type { LaterItem } from './types'

/** What she put aside for later from the daily answers, newest first; each can be removed when done. */
export function LaterDialog({ items, language, onChange, onClose, onApply, applied }: {
  items: LaterItem[]; language: string; onChange: (items: LaterItem[]) => Promise<void>; onClose: () => void
  /** "I applied" for a saved item, once she has enough works; its place is the first link in it. */ onApply: (title: string, url: string) => void; applied: (url: string) => boolean
}) {
  const { t } = useTranslation()
  const sorted = [...items].sort((a, b) => b.day.localeCompare(a.day))
  const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(language, { month: 'short', day: 'numeric' })
  return <Backdrop onClose={onClose}><div className="edit-card applications-dialog" role="dialog" aria-modal="true" aria-labelledby="later-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="later-title">{t('later')}</h2>
    {sorted.length === 0 ? <p className="tasks-empty">{t('noLater')}</p> : sorted.map((item) => <section key={item.id} className="later-item">
      <header><strong>{item.title}</strong><small>{short(item.day)}</small>
        <button type="button" className="flow-remove" aria-label={`${t('delete')} ${item.title}`} onClick={() => void onChange(items.filter((other) => other.id !== item.id))}><X aria-hidden="true" /></button>
      </header>
      <Answer text={item.text} />
      {(() => {
        const url = item.text.match(/https?:\/\/[^\s)]+/)?.[0] ?? `later:${item.id}`
        return <button type="button" className="add-theme later-button" onClick={() => onApply(item.title, url)}><Check aria-hidden="true" />{t(applied(url) ? 'appliedShort' : 'applyCall')}</button>
      })()}
    </section>)}
  </div></Backdrop>
}
