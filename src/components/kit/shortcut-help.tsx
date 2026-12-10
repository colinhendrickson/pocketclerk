"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ADMIN_SHORTCUTS } from "@/lib/kit/admin-shortcuts";
import { kt } from "@/lib/kit/copy";
import { installShortcuts, registerShortcut, showKeys } from "@/lib/kit/shortcuts";

/**
 * Mount once in the admin shell. Registers the admin's chords, and opens the list when ? is pressed (never while
 * typing in a field). Escape closes it, and focus goes back to where it was.
 */
export function ShortcutHelp() {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [mac, setMac] = useState(false);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const offs = ADMIN_SHORTCUTS.map((s) =>
      registerShortcut({ keys: s.keys, label: s.label, run: () => router.push(s.href) }),
    );
    const offKeys = installShortcuts(() => {
      const d = ref.current;
      if (d && !d.open) d.showModal();
    });
    return () => {
      for (const off of offs) off();
      offKeys();
    };
  }, [router]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcut-title"
      className="modal"
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="modal-box max-w-md">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="shortcut-title" className="text-lg font-extrabold">
            {kt("shortcuts")}
          </h2>
          <form method="dialog">
            <button className="btn btn-ghost btn-square" aria-label={kt("close")}>
              <X size={20} aria-hidden="true" />
            </button>
          </form>
        </div>
        <dl className="flex flex-col gap-1">
          {ADMIN_SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center gap-4 py-1">
              <dt className="w-28 shrink-0">
                <kbd className="kbd">{showKeys(s.keys, mac)}</kbd>
              </dt>
              <dd>{s.label}</dd>
            </div>
          ))}
          <div className="flex items-center gap-4 py-1">
            <dt className="w-28 shrink-0">
              <kbd className="kbd">?</kbd>
            </dt>
            <dd>{kt("shortcuts")}</dd>
          </div>
        </dl>
      </div>
    </dialog>
  );
}
