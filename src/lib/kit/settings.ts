/**
 * Per-device preferences. Same names and storage key (`kit.settings`) as the kit's `settings.ts`, but only the two
 * the kit assigns to PocketClerk: text size and anonymous error reports. Other kit fields in the saved value are
 * kept as they are, so adopting more of the kit later loses nothing. Nothing here is sent anywhere.
 */
export interface Settings {
  /** Send anonymous error reports (a class and a route template, never text). On by default. */
  reports: boolean;
  /** 0 follows the device's text size; otherwise a multiplier such as 1.2. */
  textScale: number;
}

export const SETTINGS_KEY = "kit.settings";
export const TEXT_SCALE_MIN = 0.85;
export const TEXT_SCALE_MAX = 1.5;

const DEFAULTS: Settings = { reports: true, textScale: 0 };

export interface SettingsStore {
  get(): Settings;
  set(patch: Partial<Settings>): void;
  subscribe(listener: () => void): () => void;
}

export function createSettingsStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined"
    ? null
    : localStorage,
): SettingsStore {
  const readRaw = (): Record<string, unknown> => {
    try {
      const parsed: unknown = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? "{}");
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      // A corrupt value must never stop the app: fall back to the defaults.
      return {};
    }
  };
  const read = (): Settings => {
    const saved = readRaw();
    return {
      reports: typeof saved.reports === "boolean" ? saved.reports : DEFAULTS.reports,
      textScale:
        typeof saved.textScale === "number" && saved.textScale >= 0 && saved.textScale <= 2
          ? saved.textScale
          : DEFAULTS.textScale,
    };
  };

  let snapshot = read();
  const listeners = new Set<() => void>();
  return {
    get: () => snapshot,
    set(patch) {
      snapshot = { ...snapshot, ...patch };
      try {
        storage?.setItem(SETTINGS_KEY, JSON.stringify({ ...readRaw(), ...snapshot }));
      } catch {
        // Private mode or a full disk: the choice still applies for this visit.
      }
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * The same rule the kit's `start.ts` applies, as a pure function so the inline first-paint script and the
 * Settings slider agree: a scale above 0 sets `data-text-scale` and `--kit-text-scale` on <html>.
 */
export function applyTextScale(scale: number, root: HTMLElement = document.documentElement): void {
  if (scale > 0) {
    root.dataset.textScale = "custom";
    root.style.setProperty("--kit-text-scale", String(scale));
  } else {
    delete root.dataset.textScale;
    root.style.removeProperty("--kit-text-scale");
  }
}

/**
 * Runs in <head> before the first paint, so a saved text size never flashes at the default size. Kept to ES5 and a
 * try/catch: it must never be the thing that breaks a page.
 */
export const FIRST_PAINT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("${SETTINGS_KEY}")||"{}");var t=s&&s.textScale;if(typeof t==="number"&&t>0&&t<=2){var r=document.documentElement;r.dataset.textScale="custom";r.style.setProperty("--kit-text-scale",String(t))}}catch(e){}`;
