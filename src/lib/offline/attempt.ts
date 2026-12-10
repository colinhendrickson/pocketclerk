import { NetworkTimeout } from "./timeout";

export type Attempt<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "offline" | "timeout" | "failed" };

/** How long a student waits on a server action before the screen says so. */
export const ACTION_TIMEOUT_MS = 15_000;

/**
 * Runs a server action so a dropped or slow connection becomes a calm result
 * instead of an exception that replaces the screen with the error page and
 * throws the student's place away. It stops waiting after `ms`; the request
 * itself cannot be cancelled, so a late success is possible. Use it only for
 * steps that are safe to repeat or that show their real state afterwards.
 * Orders do not use it: they go through the offline queue.
 */
export async function attempt<T>(
  run: () => Promise<T>,
  ms: number = ACTION_TIMEOUT_MS,
): Promise<Attempt<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NetworkTimeout(ms)), ms);
  });
  try {
    return { ok: true, value: await Promise.race([run(), deadline]) };
  } catch (error) {
    if (error instanceof NetworkTimeout) return { ok: false, reason: "timeout" };
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { ok: false, reason: "offline" };
    }
    return { ok: false, reason: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** What to tell the student when an `attempt` did not go through. */
export function attemptMessage(reason: "offline" | "timeout" | "failed"): string {
  return reason === "failed"
    ? "Something went wrong. Try again, or ask a teacher for help."
    : "The connection is not working right now. Check the Wi-Fi, then try again.";
}
