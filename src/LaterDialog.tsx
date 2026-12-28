import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { Answer } from './DailyPrompts'
import type { LaterItem } from './types'

/** What she put aside for later from the daily answers, newest first; each can be removed when done. */
export function LaterDialog({ items, language, onChange, onClose }: { items: LaterItem[]; language: string; onChange: (items: LaterItem[]) => Promise<void>; onClose: () => void }) {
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
    </section>)}
  </div></Backdrop>
}
