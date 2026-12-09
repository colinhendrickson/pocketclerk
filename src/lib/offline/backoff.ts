/**
 * Retry timing for the offline queue. Exponential growth with a cap, and "full
 * jitter": the wait is a random point between a small floor and the ceiling,
 * so iPads that lose and regain Wi-Fi together do not all retry on the same
 * beat. See docs/adr/0017-offline-order-queue.md.
 */

export const BACKOFF = {
  /** First ceiling: the wait after the first failed attempt is at most this. */
  baseMs: 2_000,
  /** No wait ever exceeds this, so a long outage still recovers within a minute of Wi-Fi returning. */
  capMs: 60_000,
  /** Stops a near-zero random draw turning into a hot loop. */
  floorMs: 500,
} as const;

/** Milliseconds to wait before attempt number `attempt + 1`, where `attempt` counts failures so far (0 = first failure). */
export function backoffDelayMs(
  attempt: number,
  random: () => number = Math.random,
  options: { baseMs: number; capMs: number; floorMs: number } = BACKOFF,
): number {
  const exponent = Math.min(Math.max(0, Math.floor(attempt)), 20);
  const ceiling = Math.min(options.capMs, options.baseMs * 2 ** exponent);
  return Math.max(options.floorMs, Math.round(random() * ceiling));
}
