"use client";

import { useEffect, useRef, useState } from "react";

import { formatUSD } from "@/lib/money";
import type { AttentionReason, OutboxEntry } from "@/lib/offline/outbox";

export interface WaitingOrdersProps {
  open: boolean;
  entries: OutboxEntry[];
  onClose: () => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}

/** One plain sentence per reason, in the words a teacher needs to act on it. */
export function reasonText(reason: AttentionReason | undefined, entry?: OutboxEntry): string {
  switch (reason) {
    case "no_shift":
      return "The shift was closed before this order could be sent.";
    case "insufficient":
      return "The money received was less than the total.";
    case "unknown_item":
      return "An item on this order is no longer on the menu.";
    case "card_disabled":
      return "Staff cards are turned off.";
    case "not_paired":
      return "This iPad is not set up for the cart.";
    case "total_differs":
      return entry?.serverTotalCents === undefined
        ? "Saved, but at a different total."
        : `Saved, but the total is ${formatUSD(entry.serverTotalCents)}, not the ${formatUSD(entry.summary.totalCents)} this iPad showed.`;
    default:
      return "The server could not read this order.";
  }
}

const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Everything saved on this iPad and not yet confirmed, so a sale is never out
 * of sight. Waiting orders just show their state; ones that need a person get
 * Try again and a two-tap Remove, because removing loses the only copy.
 */
export function WaitingOrders({ open, entries, onClose, onRetry, onRemove }: WaitingOrdersProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="waiting-orders-title">
      <div className="modal-box max-w-2xl">
        <h2 id="waiting-orders-title" className="text-[32px] font-extrabold">
          Orders saved on this iPad
        </h2>
        {entries.length === 0 ? (
          <p className="py-6 text-[22px] font-bold">Nothing is waiting. Every order was sent.</p>
        ) : (
          <ul className="flex flex-col gap-3 py-4">
            {entries.map((entry) => (
              <li key={entry.id} className="rounded-box border border-base-300 bg-base-100 p-4">
                <p className="text-[22px] font-extrabold">
                  {entry.summary.teacherName}
                  <span className="font-bold opacity-70">
                    {" · "}
                    {entry.summary.itemCount === 1 ? "1 item" : `${entry.summary.itemCount} items`}
                    {" · "}
                    <span className="tabular">{formatUSD(entry.summary.totalCents)}</span>
                    {" · "}
                    {time.format(entry.createdAt)}
                  </span>
                </p>
                {entry.state === "pending" ? (
                  <p className="text-[18px] font-bold">Waiting to send</p>
                ) : (
                  <>
                    <p role="alert" className="text-[18px] font-bold text-error">
                      {reasonText(entry.reason, entry)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {entry.reason !== "total_differs" ? (
                        <button
                          type="button"
                          className="btn min-h-[60px] text-[18px]"
                          onClick={() => onRetry(entry.id)}
                        >
                          Try again
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-outline min-h-[60px] text-[18px]"
                        onClick={() => {
                          if (confirming === entry.id || entry.reason === "total_differs") {
                            setConfirming(null);
                            onRemove(entry.id);
                          } else {
                            setConfirming(entry.id);
                          }
                        }}
                      >
                        {entry.reason === "total_differs"
                          ? "Got it"
                          : confirming === entry.id
                            ? "Tap again to remove it for good"
                            : "Remove"}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="modal-action">
          <form method="dialog">
            <button className="btn min-h-[60px] text-[22px]">Close</button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
