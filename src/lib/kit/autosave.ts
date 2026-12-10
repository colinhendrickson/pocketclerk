/**
 * Copied from app-template src/kit/autosave.ts (kit commit 4d466a8). Keep it in step with the kit: change it there first.
 * One change: the default storage is picked when first used, not when the form renders, so a server render of a
 * client component (Next.js) does not throw on `localStorage`. Worth taking back into the kit.
 */
import { useEffect, useRef, useState } from 'react'

/**
 * Forms standard (Colin: autosave everything). There is no Save button to forget. Changes are written after a short
 * pause, kept as a local draft until the server confirms (so a dead network, a closed tab or a crash loses nothing),
 * and retried when the connection returns. Honest status: saving, saved, or waiting for the network.
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'failed'

export interface Autosave<T> {
  change(value: T): void
  /** Save now (tab hiding, leaving the screen). */
  flush(): Promise<void>
  status(): SaveStatus
  subscribe(l: () => void): () => void
}

export function createAutosave<T>(opts: {
  key: string
  save: (value: T) => Promise<void>
  delayMs?: number
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  online?: () => boolean
}): Autosave<T> {
  const store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = opts.storage ?? {
    getItem: (k) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
    setItem: (k, v) => {
      if (typeof localStorage !== 'undefined') localStorage.setItem(k, v)
    },
    removeItem: (k) => {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(k)
    },
  }
  const draftKey = `kit.draft.${opts.key}`
  const online = opts.online ?? (() => navigator.onLine)
  let status: SaveStatus = 'idle'
  let pending: { value: T } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined
  const ls = new Set<() => void>()
  const set = (s: SaveStatus) => {
    status = s
    for (const l of ls) l()
  }

  const flush = async (): Promise<void> => {
    clearTimeout(timer)
    if (running) await running
    const job = pending
    if (!job) return
    if (!online()) return set('offline')
    set('saving')
    running = (async () => {
      try {
        await opts.save(job.value)
        if (pending === job) {
          pending = undefined
          store.removeItem(draftKey)
        }
        set(pending ? 'saving' : 'saved')
      } catch {
        set('failed')
      } finally {
        running = undefined
      }
    })()
    await running
    if (pending && status !== 'failed') await flush()
  }

  return {
    change(value) {
      pending = { value }
      try {
        store.setItem(draftKey, JSON.stringify(value))
      } catch {
        // Disk full: still saves to the server.
      }
      clearTimeout(timer)
      timer = setTimeout(() => void flush(), opts.delayMs ?? 600)
    },
    flush,
    status: () => status,
    subscribe(l) {
      ls.add(l)
      return () => ls.delete(l)
    },
  }
}

/** A draft left behind by a crash or a dead network, to put back in the form. */
export function loadDraft<T>(
  key: string,
  storage: Pick<Storage, 'getItem'> = localStorage,
): T | undefined {
  try {
    const raw = storage.getItem(`kit.draft.${key}`)
    return raw === null ? undefined : (JSON.parse(raw) as T)
  } catch {
    return undefined
  }
}

export function useAutosave<T>(key: string, save: (value: T) => Promise<void>) {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const ref = useRef<Autosave<T> | null>(null)
  const saveRef = useRef(save)
  saveRef.current = save
  ref.current ??= createAutosave<T>({ key, save: (v) => saveRef.current(v) })
  useEffect(() => {
    const a = ref.current
    if (!a) return
    const off = a.subscribe(() => setStatus(a.status()))
    const hide = () => void a.flush()
    const back = () => void a.flush()
    window.addEventListener('pagehide', hide)
    window.addEventListener('online', back)
    return () => {
      off()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('online', back)
      void a.flush()
    }
  }, [])
  return {
    status,
    change: (v: T) => ref.current?.change(v),
    flush: () => ref.current?.flush() ?? Promise.resolve(),
  }
}
