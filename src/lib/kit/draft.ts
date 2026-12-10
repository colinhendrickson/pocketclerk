"use client";

import { useEffect, useRef, useState } from "react";

import { loadDraft } from "./autosave";

const PREFIX = "kit.draft.";

/**
 * Forms standard for a form that makes something new: what you type is kept on the device until the server
 * confirms the save, so a closed tab, a dead network or a crash loses nothing. Same storage keys as the kit's
 * autosave (`kit.draft.<key>`). Never pass a secret: a PIN or a code is not kept.
 *
 * The form keeps its own state. This hook copies the fields to the device while there is something to keep, puts
 * a saved draft back once after mount (never during render, so the server and first client render match), and
 * forgets the draft the moment the fields are empty again, which is what a successful save does.
 *
 * `meaningful` says whether the fields hold anything the person typed (a pre-filled date alone is not).
 */
export function useDraftSync<T extends Record<string, string | boolean>>(
  key: string,
  values: T,
  restore: (saved: Partial<T>) => void,
  meaningful: (v: T) => boolean,
) {
  const [restored, setRestored] = useState(false);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;

  const json = JSON.stringify(values);
  const keep = meaningful(values);
  // The fields as they were on the very first render. Until they differ from this, nothing has been typed or
  // restored yet, so the empty first render (and React's second dev-mode pass) can never erase a saved draft.
  const initialJson = useRef(json).current;
  const touched = useRef(false);

  useEffect(() => {
    if (json !== initialJson) touched.current = true;
    if (!touched.current) return;
    try {
      if (keep) localStorage.setItem(PREFIX + key, json);
      else localStorage.removeItem(PREFIX + key);
    } catch {
      // Disk full or private mode: typing still works.
    }
    if (!keep) setRestored(false);
  }, [json, keep, key, initialJson]);

  // Read after mount, never during render, so the server and the first client render match.
  useEffect(() => {
    const saved = loadDraft<Partial<T>>(key);
    if (saved && typeof saved === "object") {
      restoreRef.current(saved);
      setRestored(true);
    }
  }, [key]);

  return { restored, dismiss: () => setRestored(false) };
}
