import { useSyncExternalStore } from 'react'

export type ToastItem = {
  id: number
  title: string
  description?: string
}

// Minimal external store: toast() can be called from anywhere (providers,
// event handlers) and every mounted <Toaster /> re-renders with the new list.
let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())

export function toast(input: { title: string; description?: string }) {
  items = [...items, { id: nextId++, ...input }]
  emit()
}

export function dismissToast(id: number) {
  items = items.filter(item => item.id !== id)
  emit()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const getSnapshot = () => items

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(subscribe, getSnapshot)
}
