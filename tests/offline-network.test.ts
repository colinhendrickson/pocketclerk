import { afterEach, describe, expect, it, vi } from "vitest";

import { attempt, attemptMessage } from "@/lib/offline/attempt";
import { createLinkTracker, probeConnection } from "@/lib/offline/connectivity";
import type { OutboxEntry } from "@/lib/offline/outbox";
import { postOrder } from "@/lib/offline/post-order";
import { fetchWithTimeout, NetworkTimeout, TIMEOUTS } from "@/lib/offline/timeout";

/**
 * How the cart reads a bad network: timeouts really cancel, anything unclear
 * is retried, only a clear answer ends an order's wait, and one dropped packet
 * does not flash an offline warning.
 */

afterEach(() => vi.useRealTimers());

const entry: OutboxEntry = {
  id: "00000000-0000-4000-8000-000000000001",
  shiftId: "00000000-0000-4000-8000-000000000002",
  order: {
    orderId: "00000000-0000-4000-8000-000000000001",
    teacherId: "00000000-0000-4000-8000-000000000003",
    paymentMethod: "cash",
    receivedCents: 1000,
    lines: [{ menuItemId: "00000000-0000-4000-8000-000000000004", qty: 1, addonIds: [] }],
  },
  summary: { teacherName: "Ms. Test", itemCount: 1, totalCents: 350, changeCents: 650, paymentMethod: "cash" },
  createdAt: 1,
  attempts: 0,
  nextAttemptAt: 0,
  state: "pending",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("postOrder", () => {
  it("sends the order id as the idempotency key and the shift it was rung under", async () => {
    const fetchImpl = vi.fn(async () => json({ ok: true, totalCents: 350, changeCents: 650 }));
    const outcome = await postOrder(entry, 1000, fetchImpl as unknown as typeof fetch);
    expect(outcome).toEqual({ kind: "saved", totalCents: 350, changeCents: 650 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/orders");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(entry.id);
    const body = JSON.parse(init.body as string);
    expect(body.orderId).toBe(entry.id);
    expect(body.shiftId).toBe(entry.shiftId);
  });

  it.each([
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a server error", () => Promise.resolve(json({}, 503))],
    ["too many requests", () => Promise.resolve(json({}, 429))],
    ["a captive portal page", () => Promise.resolve(new Response("<html>Sign in to Wi-Fi</html>", { status: 200 }))],
  ])("retries on %s", async (_name, respond) => {
    const outcome = await postOrder(entry, 1000, respond as unknown as typeof fetch);
    expect(outcome).toEqual({ kind: "retry" });
  });

  it("retries on a timeout, and the request is really cancelled", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const hang = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("aborted", "AbortError"));
        });
      })) as unknown as typeof fetch;
    const pending = postOrder(entry, 5000, hang);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toEqual({ kind: "retry" });
    expect(aborted).toBe(true);
  });

  it.each(["no_shift", "insufficient", "unknown_item", "card_disabled", "invalid"] as const)(
    "does not retry a clear refusal: %s",
    async (error) => {
      const outcome = await postOrder(entry, 1000, (async () => json({ ok: false, error })) as unknown as typeof fetch);
      expect(outcome).toEqual({ kind: "rejected", reason: error });
    },
  );

  it("treats a 403 as an iPad that is not set up", async () => {
    const outcome = await postOrder(entry, 1000, (async () => json({ ok: false, error: "not_paired" }, 403)) as unknown as typeof fetch);
    expect(outcome).toEqual({ kind: "rejected", reason: "not_paired" });
  });
});

describe("fetchWithTimeout", () => {
  it("reports a timeout as NetworkTimeout and other failures unchanged", async () => {
    vi.useFakeTimers();
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    const slow = fetchWithTimeout("/x", {}, 100, hang);
    const caught = slow.catch((e) => e);
    await vi.advanceTimersByTimeAsync(100);
    expect(await caught).toBeInstanceOf(NetworkTimeout);

    const broken = (() => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(fetchWithTimeout("/x", {}, 100, broken)).rejects.toBeInstanceOf(TypeError);
  });
});

describe("link tracker", () => {
  it("needs two failures in a row to say offline, and one success to recover", () => {
    const t = createLinkTracker();
    expect(t.record({ ok: false, ms: 4000 })).toBe("slow");
    expect(t.record({ ok: false, ms: 4000 })).toBe("offline");
    expect(t.record({ ok: true, ms: 100 })).toBe("online");
  });

  it("one dropped probe between good ones never reads as offline", () => {
    const t = createLinkTracker();
    t.record({ ok: true, ms: 100 });
    t.record({ ok: false, ms: 4000 });
    expect(t.record({ ok: true, ms: 100 })).toBe("online");
  });

  it("calls a slow answer slow", () => {
    const t = createLinkTracker();
    expect(t.record({ ok: true, ms: TIMEOUTS.slowMs + 1 })).toBe("slow");
  });

  it("believes the browser at once when it says the interface is down", () => {
    expect(createLinkTracker().noteBrowserOffline()).toBe("offline");
  });
});

describe("probeConnection", () => {
  it("only our own 204 counts as online, not a captive portal's 200", async () => {
    const ours = await probeConnection((async () => new Response(null, { status: 204 })) as unknown as typeof fetch);
    expect(ours.ok).toBe(true);
    const portal = await probeConnection((async () => new Response("login", { status: 200 })) as unknown as typeof fetch);
    expect(portal.ok).toBe(false);
    const down = await probeConnection((async () => { throw new TypeError("x"); }) as unknown as typeof fetch);
    expect(down.ok).toBe(false);
  });
});

describe("attempt", () => {
  it("returns the value", async () => {
    expect(await attempt(async () => 7)).toEqual({ ok: true, value: 7 });
  });

  it("turns a throw into a calm result, not an exception", async () => {
    expect(await attempt(async () => { throw new Error("boom"); })).toEqual({ ok: false, reason: "failed" });
  });

  it("gives up after the deadline", async () => {
    vi.useFakeTimers();
    const pending = attempt(() => new Promise<never>(() => {}), 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toEqual({ ok: false, reason: "timeout" });
  });

  it("words offline and timeout the same, failed differently", () => {
    expect(attemptMessage("offline")).toBe(attemptMessage("timeout"));
    expect(attemptMessage("failed")).not.toBe(attemptMessage("offline"));
  });
});
