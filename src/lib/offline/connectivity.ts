import { TIMEOUTS, fetchWithTimeout } from "./timeout";

/**
 * `offline` is only declared after two failed checks in a row, so one dropped
 * packet on choppy Wi-Fi does not flash a warning. A single success is enough
 * to recover. `navigator.onLine` is a hint, never proof: browsers report
 * "online" whenever a network interface is up, even with no internet.
 */
export type Link = "online" | "slow" | "offline";

export interface Probe {
  ok: boolean;
  ms: number;
}

export function createLinkTracker(initial: Link = "online") {
  let link: Link = initial;
  let failures = 0;
  return {
    get link() {
      return link;
    },
    record(probe: Probe): Link {
      if (probe.ok) {
        failures = 0;
        link = probe.ms >= TIMEOUTS.slowMs ? "slow" : "online";
      } else {
        failures += 1;
        if (failures >= 2) link = "offline";
        else if (link === "online") link = "slow";
      }
      return link;
    },
    /** The browser says the interface is down: believe it at once. */
    noteBrowserOffline(): Link {
      failures = 2;
      link = "offline";
      return link;
    },
  };
}

/** One tiny request to our own server. Resolves, never throws. */
export async function probeConnection(fetchImpl: typeof fetch = fetch): Promise<Probe> {
  const started = performance.now();
  try {
    const response = await fetchWithTimeout(
      `/api/ping?t=${Date.now()}`,
      { cache: "no-store", credentials: "omit" },
      TIMEOUTS.probeMs,
      fetchImpl,
    );
    // A captive portal answers 200 with its own page; only our own 204 counts.
    return { ok: response.status === 204, ms: performance.now() - started };
  } catch {
    return { ok: false, ms: performance.now() - started };
  }
}
