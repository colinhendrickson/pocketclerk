"use client";

import { kt } from "@/lib/kit/copy";

/** Shown once after a saved draft was put back, with a way to start over. Calm, never blocks the form. */
export function DraftNotice({ show, onStartOver }: { show: boolean; onStartOver: () => void }) {
  if (!show) return null;
  return (
    <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <span>{kt("draftBack")}</span>
      <button type="button" className="btn btn-ghost btn-sm min-h-11 underline" onClick={onStartOver}>
        {kt("draftDiscard")}
      </button>
    </p>
  );
}
