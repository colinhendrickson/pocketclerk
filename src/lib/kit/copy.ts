/**
 * Wording for the kit features (kit standard "Wording": plain, short, no blame). Same keys and defaults as the kit's
 * `kt()` and catalog; PocketClerk has no brand.config.json, so a school's copy is the one place to change them.
 */
export const copy = {
  settingsTitle: "Settings",
  appearance: "Appearance",
  textSize: "Text size",
  textSizeHint: "Follows your device until you move the slider.",
  textSizeReset: "Match my device",
  textSizeSample: "The quick brown fox jumps over the lazy dog.",
  privacy: "Privacy",
  reports: "Send anonymous error reports",
  reportsHint:
    "Only the kind of problem and the screen it happened on. Never what you typed, who you are or any student's name.",
  about: "About",
  shortcuts: "Keyboard shortcuts",
  shortcutsHint: "Press ? any time to see these.",
  trash: "Recently deleted",
  trashKeeps: "Kept for {days} days, then they leave this list. Past orders and hours are never lost.",
  trashEmpty: "Nothing deleted in the last {days} days.",
  restore: "Restore",
  restored: "Restored",
  restoreFailed: "Could not restore that. Try again.",
  saving: "Saving",
  saved: "Saved",
  savedOffline: "Saved on this device, will send when you are back online",
  saveFailed: "Could not save yet. We will keep trying, and nothing is lost.",
  draftBack: "We put back what you were typing.",
  draftDiscard: "Start over",
  close: "Close",
} as const;

export type CopyKey = keyof typeof copy;

/** Looks up a line and fills `{name}` placeholders. */
export function kt(key: CopyKey, values: Record<string, string | number> = {}): string {
  return copy[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}
