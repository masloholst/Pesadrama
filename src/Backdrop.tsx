import { useEffect, useRef, type ReactNode } from 'react'

/** A finger that slid gives no click, so the dialog closes this long after it is lifted. */
const CLICK_WAIT_MS = 80

/** The dimmed screen behind a dialog; a tap on it closes the dialog. */
export function Backdrop({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  // Selecting text in a field and letting go outside the dialog must not close it.
  const pressed = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const screen = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The keyboard of the line behind the dialog closes; a field of the dialog itself keeps it.
    const focused = document.activeElement
    if (focused instanceof HTMLElement && !screen.current?.contains(focused)) focused.blur()
    return () => window.clearTimeout(timer.current)
  }, [])

  // Without touchAction a finger that slides a little starts a scroll, and the tap is lost.
  return <div ref={screen} className="welcome-backdrop" style={{ touchAction: 'none' }}
    onPointerDown={(event) => { pressed.current = event.target === event.currentTarget }}
    onPointerUp={(event) => {
      if (pressed.current && event.target === event.currentTarget && event.pointerType !== 'mouse') timer.current = window.setTimeout(onClose, CLICK_WAIT_MS)
    }}
    onClick={(event) => {
      if (!pressed.current || event.target !== event.currentTarget) return
      window.clearTimeout(timer.current)
      onClose()
    }}>{children}</div>
}
