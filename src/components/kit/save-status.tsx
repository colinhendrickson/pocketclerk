"use client";

import { kt } from "@/lib/kit/copy";
import type { SaveStatus as Status } from "@/lib/kit/autosave";

/** The honest state of an autosaving form, in words (never color alone). Polite live region, so it is read once. */
export function SaveStatus({ status, hint }: { status: Status; hint?: string | null }) {
  const text =
    hint ??
    (status === "saving"
      ? kt("saving")
      : status === "saved"
        ? kt("saved")
        : status === "offline"
          ? kt("savedOffline")
          : status === "failed"
            ? kt("saveFailed")
            : "");
  return (
    <span
      role="status"
      aria-live="polite"
      className={`text-sm font-bold ${status === "failed" ? "text-error" : "opacity-75"}`}
    >
      {text}
    </span>
  );
}
