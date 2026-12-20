import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { insertionIndex, moveId } from './reorder'
import type { Tag } from './types'

interface Props {
  tags: Tag[]
  onTap: (tag: Tag) => void
  onOptions: (tag: Tag) => void
  /** Without it the tags have no cross. */
  onDelete?: (tag: Tag) => void
  onReorder: (ids: string[]) => Promise<void>
  /** Shown after the last tag. */
  children?: React.ReactNode
}

interface Press {
  tag: Tag
  pointerId: number
  touch: boolean
  startX: number
  startY: number
  x: number
  y: number
  /** Pointer position inside the chip, so the chip does not jump when lifted. */
  offsetX: number
  offsetY: number
  active: boolean
  moved: boolean
  order: string[]
  holdTimer?: number
}

const HOLD_MS = 280
const MOVE_TOLERANCE = 8
const EDGE = 24

/**
 * Rows of quick tags. Tap adds an entry. Hold and drag (or just drag with a mouse)
 * moves a tag, which follows the finger; hold and release opens its options.
 */
export function TagCloud({ tags, onTap, onOptions, onDelete, onReorder, children }: Props) {
  const { t } = useTranslation()
  const cloudRef = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const stopListening = useRef<() => void>(() => undefined)
  const ignoreClicksUntil = useRef(0)
  const [ghost, setGhost] = useState<{ tag: Tag; left: number; top: number } | null>(null)
  const [order, setOrder] = useState<string[] | null>(null)

  useEffect(() => {
    const cloud = cloudRef.current
    // Must be a non-passive native listener: it stops the row from scrolling during a drag.
    const blockScroll = (event: TouchEvent) => { if (press.current?.active) event.preventDefault() }
    cloud?.addEventListener('touchmove', blockScroll, { passive: false })
    return () => {
      cloud?.removeEventListener('touchmove', blockScroll)
      stopListening.current()
    }
  }, [])

  const updateDrag = () => {
    const current = press.current
    const cloud = cloudRef.current
    if (!current?.active || !cloud) return
    setGhost({ tag: current.tag, left: current.x - current.offsetX, top: current.y - current.offsetY - (current.touch ? 14 : 0) })
    const boxes = current.order.filter((id) => id !== current.tag.id).map((id) =>
      cloud.querySelector(`[data-tag-id="${CSS.escape(id)}"]`)!.getBoundingClientRect())
    current.order = moveId(current.order, current.tag.id, insertionIndex(boxes, current.x, current.y))
    setOrder(current.order)
  }

  const startDrag = () => {
    const current = press.current
    if (!current) return
    current.active = true
    if (current.touch) navigator.vibrate?.(12)
    updateDrag()
  }

  const finish = (cancelled: boolean) => {
    const current = press.current
    stopListening.current()
    press.current = null
    setGhost(null)
    if (!current?.active) return
    ignoreClicksUntil.current = Date.now() + 400
    const changed = current.order.some((id, index) => id !== tags[index]?.id)
    if (!cancelled && current.moved && changed) {
      void onReorder(current.order).finally(() => setOrder(null))
      return
    }
    setOrder(null)
    if (!cancelled && !current.moved && current.touch) onOptions(current.tag)
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>, tag: Tag) => {
    if (press.current || event.button !== 0 || (event.target as Element).closest('.tag-delete')) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const touch = event.pointerType !== 'mouse'
    press.current = {
      tag, touch, pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
      active: false, moved: false, order: tags.map((item) => item.id),
      holdTimer: touch ? window.setTimeout(startDrag, HOLD_MS) : undefined,
    }
    const onMove = (move: PointerEvent) => {
      const current = press.current
      if (!current || move.pointerId !== current.pointerId) return
      current.x = move.clientX
      current.y = move.clientY
      if (Math.hypot(current.x - current.startX, current.y - current.startY) > MOVE_TOLERANCE) {
        // A finger that moves before the hold completes is scrolling the row.
        if (!current.active && current.touch) return finish(true)
        current.moved = true
        if (!current.active) return startDrag()
      }
      updateDrag()
    }
    const onUp = (up: PointerEvent) => { if (up.pointerId === press.current?.pointerId) finish(false) }
    const onCancel = (cancel: PointerEvent) => { if (cancel.pointerId === press.current?.pointerId) finish(true) }
    // Scroll the tags while the tag is held near the top or bottom edge.
    const scrollTimer = window.setInterval(() => {
      const current = press.current
      const cloud = cloudRef.current
      if (!current?.active || !current.moved || !cloud) return
      const bounds = cloud.getBoundingClientRect()
      const step = current.y < bounds.top + EDGE ? -5 : current.y > bounds.bottom - EDGE ? 5 : 0
      if (step) {
        cloud.scrollTop += step
        updateDrag()
      }
    }, 16)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    stopListening.current = () => {
      window.clearTimeout(press.current?.holdTimer)
      window.clearInterval(scrollTimer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }

  const chip = (tag: Tag) => <>{tag.pinned && <span>★ </span>}{tag.name}</>
  const color = (tag: Tag) => ({ '--tag-color': tag.color }) as React.CSSProperties

  return (
    <div className="tag-cloud" ref={cloudRef}>
      {tags.map((tag) => {
        const position = order?.indexOf(tag.id) ?? -1
        return <div key={tag.id} data-tag-id={tag.id} className={`tag-item ${onDelete ? 'deletable' : ''} ${ghost?.tag.id === tag.id ? 'dragging' : ''}`}
          // Visual order only: moving DOM nodes mid-gesture would break touch tracking.
          style={{ ...color(tag), order: position < 0 ? undefined : position }}
          onPointerDown={(event) => handlePointerDown(event, tag)}
          onClickCapture={(event) => {
            if (Date.now() < ignoreClicksUntil.current) { event.preventDefault(); event.stopPropagation() }
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            // On touch screens this fires during the hold, which is handled above.
            if (!press.current && Date.now() >= ignoreClicksUntil.current) onOptions(tag)
          }}>
          <button type="button" title={t('tagOptions')} className={`tag-chip ${tag.pinned ? 'pinned' : ''}`} onClick={() => onTap(tag)}>{chip(tag)}</button>
          {onDelete && <button type="button" className="tag-delete" aria-label={`${t('delete')} ${tag.name}`} title={`${t('delete')} ${tag.name}`} onClick={() => onDelete(tag)}><X /></button>}
        </div>
      })}
      {children && <div className="tag-trailing">{children}</div>}
      {ghost && <div className={`tag-item tag-ghost ${onDelete ? 'deletable' : ''}`} aria-hidden="true" style={{ ...color(ghost.tag), left: ghost.left, top: ghost.top }}><span className="tag-chip">{chip(ghost.tag)}</span></div>}
    </div>
  )
}
