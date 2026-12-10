"use client";

import { useEffect } from "react";

import { installGlobalReporting } from "@/lib/kit/report";
import { reporter } from "@/lib/kit/reporter";
import { applyTextScale } from "@/lib/kit/settings";
import { settingsStore } from "@/lib/kit/store";

/**
 * Mount once in the root layout. Keeps `<html>` in step with the saved text size when it changes (the first paint
 * is handled by the inline script in the layout) and reports errors nothing else caught, anonymously.
 * Renders nothing.
 */
export function KitStart() {
  useEffect(() => {
    const apply = () => applyTextScale(settingsStore.get().textScale);
    apply();
    const off = settingsStore.subscribe(apply);
    const stop = installGlobalReporting(reporter);
    return () => {
      off();
      stop();
    };
  }, []);
  return null;
}
