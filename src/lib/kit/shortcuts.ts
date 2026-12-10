/**
 * Copied from app-template src/kit/shortcuts.ts (kit commit 4d466a8). Keep it in step with the kit: change it there first.
 */
/**
 * Keyboard standard (Colin: the full desktop set, with a ? key that lists it). Apps register shortcuts; the kit
 * ships the common ones. One-key shortcuts and two-key chords ("g" then "h", as in GitHub and Gmail). Shortcuts never
 * fire while the person is typing in a field, and "?" lists everything registered.
 */
export interface Shortcut {
  /** "k", "/", "?", "g h", "Mod+k" (Mod is Cmd on Mac, Ctrl elsewhere). */
  keys: string
  label: string
  run: () => void
}

const registry = new Map<string, Shortcut>()

export function registerShortcut(s: Shortcut): () => void {
  registry.set(s.keys, s)
  return () => registry.delete(s.keys)
}

export const allShortcuts = (): Shortcut[] =>
  [...registry.values()].sort((a, b) => a.label.localeCompare(b.label))

export function isTyping(el: EventTarget | null): boolean {
  return (
    (el as HTMLElement | null)?.matches?.('input, textarea, select, [contenteditable]') ?? false
  )
}

/** "Mod+k" as shown to the person: "⌘K" on Mac, "Ctrl+K" elsewhere. */
export function showKeys(keys: string, mac = /Mac|iPhone|iPad/.test(navigator.platform)): string {
  return keys
    .split(' ')
    .map((part) => {
      const key = part.replace('Mod+', '')
      const shown = key.length === 1 ? key.toUpperCase() : key
      if (!part.startsWith('Mod+')) return shown
      return mac ? `⌘${shown}` : `Ctrl+${shown}`
    })
    .join(' then ')
}

/** Handles keydown for the registry. Returns a teardown. */
export function installShortcuts(onHelp: () => void, win: Window = window): () => void {
  let pending: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const onKey = (e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey
    if (isTyping(e.target) && !mod) return
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (!mod && key === '?') {
      e.preventDefault()
      return onHelp()
    }
    const combo = mod ? `Mod+${key}` : key
    const chord = pending ? `${pending} ${combo}` : null
    const hit = (chord && registry.get(chord)) || registry.get(combo)
    clearTimeout(timer)
    if (hit) {
      e.preventDefault()
      pending = null
      return hit.run()
    }
    const startsChord = !mod && [...registry.keys()].some((k) => k.startsWith(`${combo} `))
    pending = startsChord ? combo : null
    if (pending) timer = setTimeout(() => (pending = null), 1000)
  }
  win.addEventListener('keydown', onKey)
  return () => win.removeEventListener('keydown', onKey)
}
