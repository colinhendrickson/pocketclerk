/** Time limits for every network call the student screens make. Nothing waits forever. */
export const TIMEOUTS = {
  /** Saving an order while the student watches: past this it is queued on the iPad instead. */
  saveNowMs: 8_000,
  /** A background send of a queued order. Longer, nobody is waiting on it. */
  backgroundSendMs: 20_000,
  /** The tiny connection check. */
  probeMs: 4_000,
  /** A probe answered slower than this counts as a slow connection. */
  slowMs: 2_500,
} as const;

export class NetworkTimeout extends Error {
  constructor(ms: number) {
    super(`No answer after ${ms} ms.`);
    this.name = "NetworkTimeout";
  }
}

/**
 * `fetch` that gives up after `ms`, actually cancelling the request. A
 * timeout is reported as `NetworkTimeout`; any other failure is rethrown
 * unchanged.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  ms: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new NetworkTimeout(ms);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
