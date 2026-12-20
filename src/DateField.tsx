import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Calendar } from './Calendar'

/** A date in the language of the app: the browser's own date field follows the language of the phone. */
export function DateField({ name, defaultValue, language, onChange }: {
  name?: string; defaultValue: string; language: string; onChange?: (day: string) => void
}) {
  const { t } = useTranslation()
  const [day, setDay] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const label = new Date(`${day}T12:00:00`).toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' })

  return <>
    <button type="button" className="date-button" aria-label={`${t('date')}: ${label}`} aria-expanded={open} onClick={() => setOpen(!open)}>{label}<CalendarDays aria-hidden="true" /></button>
    {name && <input type="hidden" name={name} value={day} />}
    {open && <Calendar title={label} selected={day} dates={{ from: day, to: day }} language={language}
      onPick={(picked) => { setDay(picked); setOpen(false); onChange?.(picked) }} />}
  </>
}
