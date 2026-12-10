"use client";

import { useState } from "react";

import { kt } from "@/lib/kit/copy";
import type { DeletedKind } from "@/lib/recently-deleted";

import { RestoreButton } from "./restore-button";

export interface DeletedRowView {
  kind: DeletedKind;
  id: string;
  label: string;
  kindLabel: string;
  /** Whole days left, worked out on the server at render time. */
  daysLeft: number;
}

/**
 * The list is a snapshot of this visit. A restore refreshes the page from the server, which would drop the row
 * (and the word "Restored") a moment after the press; keeping the snapshot lets the person see what happened.
 * Leaving and coming back loads a fresh list.
 */
export function DeletedList({ rows }: { rows: DeletedRowView[] }) {
  const [snapshot] = useState(rows);

  if (snapshot.length === 0) {
    return <p className="p-5">{kt("trashEmpty", { days: 7 })}</p>;
  }
  return (
    <ul className="divide-y divide-base-300">
      {snapshot.map((r) => (
        <li key={`${r.kind}:${r.id}`} className="flex items-center justify-between gap-4 p-4">
          <div className="min-w-0">
            <p className="truncate font-bold">{r.label}</p>
            <p className="text-sm opacity-75">
              {r.kindLabel}, {r.daysLeft === 1 ? "1 day left" : `${r.daysLeft} days left`}
            </p>
          </div>
          <RestoreButton kind={r.kind} id={r.id} label={r.label} />
        </li>
      ))}
    </ul>
  );
}
