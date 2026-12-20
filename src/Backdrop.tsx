import { useRef, type ReactNode } from 'react'

/** The dimmed screen behind a dialog; a tap on it closes the dialog. */
export function Backdrop({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  // Selecting text in a field and letting go outside the dialog must not close it.
  const pressed = useRef(false)
  return <div className="welcome-backdrop" onPointerDown={(event) => { pressed.current = event.target === event.currentTarget }}
    onClick={(event) => { if (pressed.current && event.target === event.currentTarget) onClose() }}>{children}</div>
}
