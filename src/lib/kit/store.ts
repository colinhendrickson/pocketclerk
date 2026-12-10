"use client";

import { useSyncExternalStore } from "react";

import { createSettingsStore, type Settings } from "./settings";

/** The app's one settings store (client only). */
export const settingsStore = createSettingsStore();

const SERVER: Settings = { reports: true, textScale: 0 };

export function useSettings(): Settings {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => SERVER);
}
