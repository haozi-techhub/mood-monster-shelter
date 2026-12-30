export interface StoragePort {
  get: (key: string) => unknown
  set: (key: string, value: unknown) => void
  remove: (key: string) => void
}

export type StorageIssue = 'temporary' | 'clear_failed' | null

// This overlay lives only for this page runtime. It is never a durable backup.
export function createLocalStore(port: StoragePort) {
  const pending = new Map<string, { value: unknown } | { removed: true }>()
  const failures = new Map<string, 'read' | 'write' | 'remove'>()
  const unreadable = new Set<string>()
  const listeners = new Set<() => void>()
  let issue: StorageIssue = null
  const update = () => {
    const next = [...failures.values()].includes('remove') ? 'clear_failed' : failures.size ? 'temporary' : null
    if (next === issue) return
    issue = next
    // Reads can happen during React rendering. Notify after that render completes.
    void Promise.resolve().then(() => listeners.forEach((listener) => listener()))
  }
  const read = <T>(key: string, fallback: T): T => {
    const buffered = pending.get(key)
    if (buffered) return 'removed' in buffered ? fallback : buffered.value as T
    if (unreadable.has(key)) return fallback
    try {
      const value = port.get(key)
      return value === undefined || value === null || value === '' ? fallback : value as T
    } catch {
      // Do not overwrite an unreadable history with an empty fallback during purge.
      unreadable.add(key)
      failures.set(key, 'read')
      update()
      return fallback
    }
  }
  const write = (key: string, value: unknown): boolean => {
    pending.set(key, { value })
    if (unreadable.has(key) || failures.get(key) === 'remove') return false
    try {
      port.set(key, value)
      pending.delete(key)
      failures.delete(key)
      update()
      return true
    } catch {
      failures.set(key, 'write')
      update()
      return false
    }
  }
  const remove = (key: string): boolean => {
    pending.set(key, { removed: true })
    try {
      port.remove(key)
      pending.delete(key)
      unreadable.delete(key)
      failures.delete(key)
      update()
      return true
    } catch {
      failures.set(key, 'remove')
      update()
      return false
    }
  }
  return {
    read, write, remove,
    removeMany: (keys: string[]) => keys.map(remove).every(Boolean),
    getIssue: () => issue,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
