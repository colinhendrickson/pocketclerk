import { describe, expect, it, vi } from "vitest";

import { BACKOFF, backoffDelayMs } from "@/lib/offline/backoff";
import {
  localStorageStore,
  memoryStore,
  type OutboxEntry,
} from "@/lib/offline/outbox";
import { applyOutcome, drainOutbox, nextDueAt, type SendOutcome } from "@/lib/offline/sync";
import type { CompleteOrderInput } from "@/lib/validate";

/**
 * The offline order queue. These pin the promises the cart makes on bad Wi-Fi:
 * an order is never dropped by a failed attempt, never sent twice as two sales
 * (the id is the idempotency key), and a refusal or a changed total is shown
 * to a person instead of vanishing.
 */

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function order(n: number): CompleteOrderInput {
  return {
    orderId: ID(n),
    teacherId: ID(900),
    paymentMethod: "cash",
    receivedCents: 1000,
    lines: [{ menuItemId: ID(800), qty: 1, addonIds: [] }],
  };
}

function entry(n: number, patch: Partial<OutboxEntry> = {}): OutboxEntry {
  return {
    id: ID(n),
    shiftId: ID(700),
    order: order(n),
    summary: {
      teacherName: "Ms. Test",
      itemCount: 1,
      totalCents: 350,
      changeCents: 650,
      paymentMethod: "cash",
    },
    createdAt: n,
    attempts: 0,
    nextAttemptAt: 0,
    state: "pending",
    ...patch,
  };
}

const saved = (totalCents = 350): SendOutcome => ({ kind: "saved", totalCents, changeCents: 650 });

describe("backoff", () => {
  it("grows exponentially up to the cap", () => {
    const top = () => 0.999999;
    expect(backoffDelayMs(0, top)).toBeLessThanOrEqual(BACKOFF.baseMs);
    expect(backoffDelayMs(1, top)).toBeLessThanOrEqual(BACKOFF.baseMs * 2);
    expect(backoffDelayMs(2, top)).toBeGreaterThan(backoffDelayMs(0, top));
    expect(backoffDelayMs(50, top)).toBeLessThanOrEqual(BACKOFF.capMs);
  });

  it("is spread out with jitter and never a hot loop", () => {
    const delays = new Set([0.1, 0.4, 0.7, 0.95].map((r) => backoffDelayMs(4, () => r)));
    expect(delays.size).toBe(4);
    expect(backoffDelayMs(8, () => 0)).toBe(BACKOFF.floorMs);
  });
});

describe("drainOutbox", () => {
  it("removes orders the server saved and sends oldest first", async () => {
    const store = memoryStore([entry(2), entry(1), entry(3)]);
    const sent: string[] = [];
    const result = await drainOutbox(store, async (e) => (sent.push(e.id), saved()));
    expect(sent).toEqual([ID(1), ID(2), ID(3)]);
    expect(result).toEqual({ saved: 3, retrying: 0, attention: 0 });
    expect(await store.all()).toEqual([]);
  });

  it("keeps an order after a network failure and stops the pass", async () => {
    const store = memoryStore([entry(1), entry(2)]);
    const send = vi.fn(async (): Promise<SendOutcome> => ({ kind: "retry" }));
    const result = await drainOutbox(store, send, { now: () => 1_000, random: () => 0.5 });
    expect(send).toHaveBeenCalledTimes(1); // the second would fail the same way
    expect(result.retrying).toBe(1);
    const rows = await store.all();
    expect(rows).toHaveLength(2);
    const first = rows.find((r) => r.id === ID(1))!;
    expect(first.attempts).toBe(1);
    expect(first.nextAttemptAt).toBeGreaterThan(1_000);
    expect(first.state).toBe("pending");
  });

  it("waits for an order's backoff unless forced", async () => {
    const store = memoryStore([entry(1, { nextAttemptAt: 5_000 })]);
    const send = vi.fn(async () => saved());
    await drainOutbox(store, send, { now: () => 1_000 });
    expect(send).not.toHaveBeenCalled();
    await drainOutbox(store, send, { now: () => 1_000, force: true });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("flags a refused order for a person and keeps it", async () => {
    const store = memoryStore([entry(1)]);
    const result = await drainOutbox(store, async () => ({ kind: "rejected", reason: "no_shift" }));
    expect(result.attention).toBe(1);
    const [row] = await store.all();
    expect(row).toMatchObject({ state: "attention", reason: "no_shift" });
  });

  it("flags an order saved at a different total, since the till would disagree", async () => {
    const store = memoryStore([entry(1)]);
    await drainOutbox(store, async () => saved(400));
    const [row] = await store.all();
    expect(row).toMatchObject({ state: "attention", reason: "total_differs", serverTotalCents: 400 });
  });

  it("does not resend an order that needs attention", async () => {
    const store = memoryStore([entry(1, { state: "attention", reason: "invalid" })]);
    const send = vi.fn(async () => saved());
    await drainOutbox(store, send, { force: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("resending after a lost response is safe: the same id both times", async () => {
    // First attempt: the server saved it but the answer was lost, so we saw a retry.
    const store = memoryStore([entry(1)]);
    const ids: string[] = [];
    let call = 0;
    const send = async (e: OutboxEntry): Promise<SendOutcome> => {
      ids.push(e.order.orderId);
      return ++call === 1 ? { kind: "retry" } : saved();
    };
    await drainOutbox(store, send, { now: () => 0, random: () => 0.5 });
    await drainOutbox(store, send, { force: true });
    expect(ids).toEqual([ID(1), ID(1)]);
    expect(await store.all()).toEqual([]);
  });
});

describe("applyOutcome and nextDueAt", () => {
  it("schedules the next try with backoff on a retry", async () => {
    const store = memoryStore([entry(1)]);
    expect(await applyOutcome(store, entry(1), { kind: "retry" }, { now: () => 100, random: () => 1 }))
      .toBe("retrying");
    const [row] = await store.all();
    expect(row.nextAttemptAt).toBe(100 + BACKOFF.baseMs);
  });

  it("reports the soonest due time among waiting orders only", () => {
    expect(nextDueAt([])).toBeNull();
    expect(
      nextDueAt([entry(1, { nextAttemptAt: 900 }), entry(2, { nextAttemptAt: 300 }), entry(3, { state: "attention", nextAttemptAt: 1 })]),
    ).toBe(300);
  });
});

describe("storage", () => {
  function fakeStorage(): Storage {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
      clear: () => map.clear(),
      key: () => null,
      get length() {
        return map.size;
      },
    };
  }

  it("localStorage fallback round-trips and replaces by id", async () => {
    const storage = fakeStorage();
    const a = localStorageStore(storage);
    await a.put(entry(1));
    await a.put(entry(1, { attempts: 3 }));
    await a.put(entry(2));
    // A new instance sees the same data: it survives a reload.
    const b = localStorageStore(storage);
    const rows = await b.all();
    expect(rows.map((r) => [r.id, r.attempts])).toEqual([[ID(1), 3], [ID(2), 0]]);
    await b.remove(ID(1));
    expect((await a.all()).map((r) => r.id)).toEqual([ID(2)]);
  });

  it("localStorage fallback survives corrupt data", async () => {
    const storage = fakeStorage();
    storage.setItem("pocketclerk-outbox", "{not json");
    expect(await localStorageStore(storage).all()).toEqual([]);
  });

  it("memory store hands out copies, not live objects", async () => {
    const store = memoryStore([entry(1)]);
    const [row] = await store.all();
    row.attempts = 99;
    expect((await store.all())[0].attempts).toBe(0);
  });
});
