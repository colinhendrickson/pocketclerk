import { fetchWithTimeout } from "./timeout";
import type { OutboxEntry, RejectReason } from "./outbox";
import type { SendOutcome } from "./sync";

const REASONS: readonly RejectReason[] = [
  "no_shift",
  "invalid",
  "insufficient",
  "unknown_item",
  "card_disabled",
  "not_paired",
];

/**
 * Sends one queued order to the cart's order endpoint. The order id travels as
 * the `Idempotency-Key` header as well as in the body, and the server checks
 * they match. Anything that does not come back as a clear answer (network
 * error, timeout, 5xx, 429, an unreadable body) is `retry`, because the sale
 * may or may not have saved and repeating it is harmless.
 */
export async function postOrder(
  entry: OutboxEntry,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<SendOutcome> {
  let response: Response;
  try {
    response = await fetchWithTimeout(
      "/api/orders",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": entry.id },
        body: JSON.stringify({ ...entry.order, shiftId: entry.shiftId }),
        cache: "no-store",
        credentials: "same-origin",
      },
      timeoutMs,
      fetchImpl,
    );
  } catch {
    // Offline, timed out, or the connection dropped mid-request: unknown outcome.
    return { kind: "retry" };
  }

  if (response.status === 429 || response.status >= 500) return { kind: "retry" };
  if (response.status === 403) return { kind: "rejected", reason: "not_paired" };

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // A captive portal or proxy answering with a page of its own is not our server.
    return { kind: "retry" };
  }
  const data = body as {
    ok?: unknown;
    totalCents?: unknown;
    changeCents?: unknown;
    error?: unknown;
  };

  if (response.ok && data.ok === true && Number.isInteger(data.totalCents)) {
    return {
      kind: "saved",
      totalCents: data.totalCents as number,
      changeCents: Number.isInteger(data.changeCents) ? (data.changeCents as number) : null,
    };
  }
  if (data.ok === false && REASONS.includes(data.error as RejectReason)) {
    return { kind: "rejected", reason: data.error as RejectReason };
  }
  return response.status >= 400 && response.status < 500
    ? { kind: "rejected", reason: "invalid" }
    : { kind: "retry" };
}
