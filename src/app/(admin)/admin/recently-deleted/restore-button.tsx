"use client";

import { useState, useTransition } from "react";

import { kt } from "@/lib/kit/copy";
import type { DeletedKind } from "@/lib/recently-deleted";

import { restoreDeletedItem } from "./actions";

/** Restores one row. The row says what happened in words, not just a color, and the button never double-sends. */
export function RestoreButton({ kind, id, label }: { kind: DeletedKind; id: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  if (state === "done") {
    return (
      <span role="status" className="font-bold text-success">
        {kt("restored")}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        aria-label={`${kt("restore")} ${label}`}
        className="btn btn-outline btn-sm min-h-11"
        onClick={() =>
          startTransition(async () => {
            const result = await restoreDeletedItem({ kind, id });
            setState(result.ok ? "done" : "failed");
          })
        }
      >
        {pending ? "Restoring…" : kt("restore")}
      </button>
      {state === "failed" ? (
        <span role="alert" className="text-sm font-bold text-error">
          {kt("restoreFailed")}
        </span>
      ) : null}
    </div>
  );
}
