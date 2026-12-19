import type { Tag } from './types'

export interface ConfirmRequest { kind: 'confirm'; message: string; action: string; resolve: (confirmed: boolean) => void }
export type TagAction = { type: 'save'; name: string } | { type: 'pin' } | { type: 'delete' } | null
export interface TagRequest { kind: 'tag'; tag: Tag; resolve: (action: TagAction) => void }
export type DialogRequest = ConfirmRequest | TagRequest

let current: DialogRequest | null = null
const listeners = new Set<() => void>()
const show = (request: DialogRequest | null) => {
  current = request
  listeners.forEach((listener) => listener())
}

export const getDialog = () => current
export const subscribeDialog = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** In-app replacement for window.confirm, whose buttons are in the phone's language. */
export const askConfirm = (message: string, action: string) => new Promise<boolean>((resolve) => {
  show({ kind: 'confirm', message, action, resolve: (confirmed) => { show(null); resolve(confirmed) } })
})

export const askTagAction = (tag: Tag) => new Promise<TagAction>((resolve) => {
  show({ kind: 'tag', tag, resolve: (action) => { show(null); resolve(action) } })
})
