import { useState } from 'react'
import { completeTimeInput, formatTimeInput } from './timeFormat'

/** 24-hour time field that puts the colon and zeros in by itself. */
export function TimeInput({ name, label, defaultValue }: { name: string; label: string; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue)
  const complete = () => setValue(completeTimeInput(value))
  return <input name={name} type="text" inputMode="numeric" autoComplete="off" aria-label={label} placeholder="HH:MM"
    pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" required value={value}
    onChange={(event) => setValue(formatTimeInput(event.target.value))}
    // Selected, so that typing replaces the old time. Deferred: the tap itself would drop the selection.
    onFocus={(event) => { const input = event.currentTarget; window.setTimeout(() => input.select(), 0) }}
    onBlur={complete}
    onKeyDown={(event) => { if (event.key === 'Enter') complete() }} />
}
