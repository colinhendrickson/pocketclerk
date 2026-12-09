import { backoffDelayMs } from "./backoff";
import { byCreatedAt, type OutboxEntry, type OutboxStore, type RejectReason } from "./outbox";

/** What one attempt to send an order told us. */
export type SendOutcome =
  | { kind: "saved"; totalCents: number; changeCents: number | null }
  /** Might or might not have reached the server. Always safe to repeat, because of the idempotency key. */
  | { kind: "retry" }
  /** The server understood and said no. Repeating will not help. */
  | { kind: "rejected"; reason: RejectReason };

export interface DrainResult {
  saved: number;
  retrying: number;
  attention: number;
}

export interface DrainOptions {
  now?: () => number;
  random?: () => number;
  /** Send due entries regardless of their backoff timer, for a "Try again" tap. */
  force?: boolean;
  /** Called after each entry changes, so the screen can follow along. */
  onChange?: () => void;
}

/**
 * Records what an attempt told us about one entry: a saved order leaves the
 * queue (or is flagged if the server's total differs from what the student
 * saw), a refused one is flagged for a person, and a failed attempt schedules
 * the next try with backoff.
 */
export async function applyOutcome(
  store: OutboxStore,
  entry: OutboxEntry,
  outcome: SendOutcome,
  { now = Date.now, random = Math.random }: Pick<DrainOptions, "now" | "random"> = {},
): Promise<keyof DrainResult> {
  if (outcome.kind === "saved") {
    if (outcome.totalCents !== entry.summary.totalCents) {
      await store.put({
        ...entry,
        state: "attention",
        reason: "total_differs",
        serverTotalCents: outcome.totalCents,
      });
      return "attention";
    }
    await store.remove(entry.id);
    return "saved";
  }
  if (outcome.kind === "rejected") {
    await store.put({ ...entry, state: "attention", reason: outcome.reason });
    return "attention";
  }
  await store.put({
    ...entry,
    attempts: entry.attempts + 1,
    nextAttemptAt: now() + backoffDelayMs(entry.attempts, random),
  });
  return "retrying";
}

/**
 * One pass over the queue. Due entries are sent oldest first, one at a time. A
 * network failure stops the pass: the rest would fail the same way, so they
 * wait for the next pass instead of hammering a struggling connection. Entries
 * the server saved leave the queue; entries it refused stay, flagged for a
 * person; a total that differs from what the student saw is flagged too, since
 * the till and the record would then disagree.
 */
export async function drainOutbox(
  store: OutboxStore,
  send: (entry: OutboxEntry) => Promise<SendOutcome>,
  { now = Date.now, random = Math.random, force = false, onChange }: DrainOptions = {},
): Promise<DrainResult> {
  const result: DrainResult = { saved: 0, retrying: 0, attention: 0 };
  const entries = (await store.all()).sort(byCreatedAt);

  for (const entry of entries) {
    if (entry.state !== "pending") continue;
    if (!force && entry.nextAttemptAt > now()) {
      result.retrying += 1;
      continue;
    }

    const outcome = await send(entry);
    const settled = await applyOutcome(store, entry, outcome, { now, random });
    result[settled] += 1;
    onChange?.();
    if (settled === "retrying") break;
  }
  return result;
}

/** The soonest moment a waiting entry is due, or null if none is waiting. */
export function nextDueAt(entries: readonly OutboxEntry[]): number | null {
  const due = entries.filter((entry) => entry.state === "pending").map((entry) => entry.nextAttemptAt);
  return due.length === 0 ? null : Math.min(...due);
}
