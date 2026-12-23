import { useRef, useState } from 'react'
import { completeTimeInput, formatTimeInput } from './timeFormat'

/** 24-hour time field that puts the colon and zeros in by itself. */
export function TimeInput({ name, label, defaultValue, onChange }: { name?: string; label: string; defaultValue: string; onChange?: (value: string) => void }) {
  const [value, setValue] = useState(defaultValue)
  const justFocused = useRef(false)
  const handleChange = (typed: string) => {
    // Some keyboards drop the selection: the first digit still has to replace the old time.
    const replaces = justFocused.current && value.length === 5 && typed.startsWith(value)
    justFocused.current = false
    const next = formatTimeInput(replaces ? typed.slice(value.length) : typed)
    setValue(next)
    onChange?.(next)
  }
  const complete = () => {
    const next = completeTimeInput(value)
    setValue(next)
    onChange?.(next)
  }
  return <input name={name} type="text" inputMode="numeric" autoComplete="off" aria-label={label} placeholder="HH:MM"
    pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" required value={value}
    onChange={(event) => handleChange(event.target.value)}
    // Selected, so that typing replaces the old time. Deferred: the tap itself would drop the selection.
    onFocus={(event) => { justFocused.current = true; const input = event.currentTarget; window.setTimeout(() => input.select(), 0) }}
    onBlur={complete}
    onKeyDown={(event) => { if (event.key === 'Enter') complete() }} />
}
