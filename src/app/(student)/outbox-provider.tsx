"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ConnectionBanner } from "@/components/connection-banner";
import { WaitingOrders } from "@/components/waiting-orders";
import { createLinkTracker, probeConnection, type Link } from "@/lib/offline/connectivity";
import {
  openOutboxStore,
  type OutboxEntry,
  type OutboxStore,
  type OutboxSummary,
  type RejectReason,
} from "@/lib/offline/outbox";
import { postOrder } from "@/lib/offline/post-order";
import { applyOutcome, drainOutbox, nextDueAt } from "@/lib/offline/sync";
import { TIMEOUTS } from "@/lib/offline/timeout";
import type { CompleteOrderInput } from "@/lib/validate";

/** How often the connection is checked: often when it is down, so recovery is noticed fast. */
const PROBE_MS = { online: 20_000, slow: 8_000, offline: 5_000 } as const;
/** How long "All orders sent" stays up. */
const SYNCED_NOTICE_MS = 4_000;

export type SubmitResult =
  | { kind: "saved"; totalCents: number; changeCents: number | null }
  /** Kept safely on this iPad; it will send on its own. */
  | { kind: "queued" }
  | { kind: "rejected"; reason: RejectReason }
  /** Could not even be written to this iPad. The only case where a sale is at risk. */
  | { kind: "not_stored" };

interface OutboxState {
  link: Link;
  /** Orders still waiting to send. */
  waiting: number;
  /** Waiting orders belonging to one shift, for the clock-out check. */
  waitingForShift: (shiftId: string) => number;
  syncing: boolean;
  /** Takes a sale: stored first, then sent. Resolves quickly even on a dead connection. */
  submit: (order: CompleteOrderInput, shiftId: string, summary: OutboxSummary) => Promise<SubmitResult>;
  /** Sends everything waiting now, ignoring the retry timers. */
  sendNow: () => Promise<void>;
}

const OutboxContext = createContext<OutboxState | null>(null);

export function useOutbox(): OutboxState {
  const state = useContext(OutboxContext);
  if (!state) throw new Error("useOutbox must be used inside OutboxProvider.");
  return state;
}

/**
 * Owns the offline order queue for the student screens, like PrinterProvider
 * owns the printer: in the layout, so the queue and its timers outlast page
 * changes. It keeps one honest idea of the connection (a real request to our
 * own server, not just `navigator.onLine`), sends waiting orders when it can,
 * and renders the status bar. See docs/adr/0017-offline-order-queue.md.
 */
export function OutboxProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<OutboxStore | null>(null);
  const trackerRef = useRef(createLinkTracker());
  const sendingRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [durable, setDurable] = useState(true);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  const [link, setLink] = useState<Link>("online");
  const [syncing, setSyncing] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const [open, setOpen] = useState(false);
  const linkRef = useRef<Link>("online");

  const refresh = useCallback(async () => {
    const store = storeRef.current;
    if (store) setEntries((await store.all()).sort((a, b) => a.createdAt - b.createdAt));
  }, []);

  const updateLink = useCallback((next: Link) => {
    linkRef.current = next;
    setLink(next);
  }, []);

  /** One send pass. Only one runs at a time, here and across tabs. */
  const send = useCallback(
    async (force: boolean) => {
      const store = storeRef.current;
      if (!store || sendingRef.current) return;
      sendingRef.current = true;
      setSyncing(true);
      try {
        const run = async () => {
          const result = await drainOutbox(
            store,
            (entry) => postOrder(entry, TIMEOUTS.backgroundSendMs),
            { force, onChange: () => void refresh() },
          );
          if (result.saved > 0 && result.retrying === 0 && result.attention === 0) {
            setJustSynced(true);
            setTimeout(() => setJustSynced(false), SYNCED_NOTICE_MS);
          }
        };
        // A second tab must not send the same orders at the same time. The
        // idempotency key would make it harmless, but it would double the traffic.
        if (typeof navigator !== "undefined" && navigator.locks) {
          await navigator.locks.request("pocketclerk-outbox", { ifAvailable: true }, async (lock) => {
            if (lock) await run();
          });
        } else {
          await run();
        }
      } finally {
        sendingRef.current = false;
        setSyncing(false);
        await refresh();
      }
    },
    [refresh],
  );

  /* Open the store once, and ask the browser not to clear it. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const opened = await openOutboxStore();
      if (cancelled) return;
      storeRef.current = opened.store;
      setDurable(opened.durable);
      try {
        await navigator.storage?.persist?.();
      } catch {
        // Best effort: Safari answers without a prompt and may say no.
      }
      await refresh();
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  /* Watch the connection; send what is waiting when it comes back. */
  useEffect(() => {
    if (!ready) return;
    const tracker = trackerRef.current;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    const check = async () => {
      const before = linkRef.current;
      const after = tracker.record(await probeConnection());
      if (stopped) return;
      updateLink(after);
      if (before === "offline" && after !== "offline") void send(true);
      timer = setTimeout(check, PROBE_MS[after]);
    };
    const checkSoon = () => {
      clearTimeout(timer);
      void check();
    };

    const onOffline = () => updateLink(tracker.noteBrowserOffline());
    const onVisible = () => {
      if (document.visibilityState === "visible") checkSoon();
    };
    window.addEventListener("online", checkSoon);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    if (!navigator.onLine) onOffline();
    void check();

    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", checkSoon);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ready, send, updateLink]);

  /* Retry timers: wake when the next waiting order is due. */
  useEffect(() => {
    const due = nextDueAt(entries);
    if (due === null || link === "offline") return;
    const timer = setTimeout(() => void send(false), Math.max(0, due - Date.now()));
    return () => clearTimeout(timer);
  }, [entries, link, send]);

  const submit = useCallback<OutboxState["submit"]>(
    async (order, shiftId, summary) => {
      const store = storeRef.current;
      if (!store) return { kind: "not_stored" };
      const now = Date.now();
      const entry: OutboxEntry = {
        id: order.orderId,
        shiftId,
        order,
        summary,
        createdAt: now,
        attempts: 0,
        // The background sender leaves it alone while the student's own try is in flight.
        nextAttemptAt: now + TIMEOUTS.saveNowMs + 2_000,
        state: "pending",
      };
      try {
        await store.put(entry); // write-ahead: stored before any network call
      } catch {
        return { kind: "not_stored" };
      }
      void refresh();

      const outcome = await postOrder(entry, TIMEOUTS.saveNowMs);
      if (outcome.kind === "saved") {
        await store.remove(entry.id);
        void refresh();
        return { kind: "saved", totalCents: outcome.totalCents, changeCents: outcome.changeCents };
      }
      if (outcome.kind === "rejected") {
        // The student is looking at the screen, so tell them now; nothing to queue.
        await store.remove(entry.id);
        void refresh();
        return { kind: "rejected", reason: outcome.reason };
      }
      await applyOutcome(store, entry, outcome);
      void refresh();
      return { kind: "queued" };
    },
    [refresh],
  );

  const state = useMemo<OutboxState>(() => {
    const pending = entries.filter((entry) => entry.state === "pending");
    return {
      link,
      waiting: pending.length,
      waitingForShift: (shiftId) => pending.filter((entry) => entry.shiftId === shiftId).length,
      syncing,
      submit,
      sendNow: () => send(true),
    };
  }, [entries, link, syncing, submit, send]);

  const attention = entries.filter((entry) => entry.state === "attention");

  return (
    <OutboxContext value={state}>
      <ConnectionBanner
        link={link}
        waiting={state.waiting}
        attention={attention.length}
        syncing={syncing}
        durable={durable}
        justSynced={justSynced}
        onOpen={() => setOpen(true)}
      />
      {children}
      <WaitingOrders
        open={open}
        entries={entries}
        onClose={() => setOpen(false)}
        onRetry={async (id) => {
          const entry = entries.find((row) => row.id === id);
          if (!entry || !storeRef.current) return;
          await storeRef.current.put({
            ...entry,
            state: "pending",
            reason: undefined,
            attempts: 0,
            nextAttemptAt: 0,
          });
          await refresh();
          void send(true);
        }}
        onRemove={async (id) => {
          await storeRef.current?.remove(id);
          await refresh();
        }}
      />
    </OutboxContext>
  );
}
