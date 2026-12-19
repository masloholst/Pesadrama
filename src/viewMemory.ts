import { useEffect, useRef, useState } from 'react'
import { storageName } from './preview'

/**
 * The open page and its view are kept on this device, so that a reload, an
 * update or Android closing the app brings back the same place.
 */
const PREFIX = 'pesadrama-view-'
const SCROLLERS = '.message-list, .diary-scroll, .main-content'

export function readView<T>(name: string, initial: T): T {
  try {
    const saved = localStorage.getItem(storageName(PREFIX + name))
    return saved === null ? initial : JSON.parse(saved) as T
  } catch {
    return initial
  }
}

export function writeView(name: string, value: unknown) {
  // Storage can be full or blocked; the app then simply starts from the default view.
  try { localStorage.setItem(storageName(PREFIX + name), JSON.stringify(value)) } catch { /* nothing to do */ }
}

/** useState that survives a restart of the app. */
export function useSavedView<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => readView(name, initial))
  useEffect(() => writeView(name, value), [name, value])
  return [value, setValue] as const
}

interface ScrollPlace { screen: string; top: number; atEnd: boolean }

/** Returns to the scroll position once, after the first load; later page changes start as usual. */
export function useSavedScroll(screen: string, loaded: boolean) {
  const place = useRef(readView<ScrollPlace | null>('scroll', null))

  useEffect(() => {
    if (!loaded) return
    const saved = place.current
    place.current = null
    const scroller = [...document.querySelectorAll<HTMLElement>(SCROLLERS)].pop()
    if (saved?.screen === screen) scroller?.scrollTo({ top: saved.atEnd ? scroller.scrollHeight : saved.top, behavior: 'instant' })
    else writeView('scroll', null)

    let timer = 0
    const save = () => {
      const element = [...document.querySelectorAll<HTMLElement>(SCROLLERS)].pop()
      if (element) writeView('scroll', {
        screen, top: element.scrollTop, atEnd: element.scrollTop > 0 && element.scrollHeight - element.clientHeight - element.scrollTop < 4,
      } satisfies ScrollPlace)
    }
    const onScroll = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(save, 150)
    }
    // Scroll events do not bubble, so they are caught on the way down.
    document.addEventListener('scroll', onScroll, true)
    // The page can also grow without scrolling, so the place is saved again on leaving.
    document.addEventListener('visibilitychange', save)
    window.addEventListener('pagehide', save)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('visibilitychange', save)
      window.removeEventListener('pagehide', save)
    }
  }, [screen, loaded])
}
