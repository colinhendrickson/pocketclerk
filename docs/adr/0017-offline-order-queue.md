# 17. Orders survive bad Wi-Fi: a queue on the iPad

Status: accepted

## Context

The cart rolls between classrooms on school Wi-Fi. Colin's standing rule for
every app is that it fails gracefully on slow, choppy, spotty or absent
networks, and for a till the one thing that must never happen is a lost or
doubled sale.

Before this change the order screen already loaded the teachers, menu and
add-ons up front, so a sale could be built with no network. But the final tap
called a server action. When that failed the student saw "Something went wrong.
Check Today's orders before trying again" and the order stayed on screen with no
safe way to resume it. Three constraints shaped the fix:

- **The cart iPad runs in Bluefy** (needed for the Bluetooth printer), which is a
  WebKit `WKWebView` browser. Service workers are not reliably available in
  `WKWebView`, and Bluefy cannot install a PWA. So correctness cannot depend on a
  service worker.
- **Next.js runs a page's server actions one at a time and cannot cancel them.**
  One action hung on a dead connection freezes every later tap.
- **The server already records an order id once** (ADR 2, `placeOrder`), so a
  retried sale returns the recorded result instead of counting twice.

## Decision

1. **Write-ahead outbox.** Every sale is written to an outbox on the iPad
   (IndexedDB, falling back to localStorage, then memory with a visible warning)
   before any network call. The order id is the idempotency key. The outbox
   survives a reload, a crash or a dead battery.
2. **A real endpoint, not a server action.** `POST /api/orders` takes the order
   with an `Idempotency-Key` header that must equal the body's order id. It is
   called with `fetch` and an `AbortController` deadline, so it truly cancels.
   It refuses cross-site requests and unpaired devices.
3. **Timeouts and retries.** The student waits at most 8 seconds. After that the
   sale stays queued and the cart carries on; background sends use 20 seconds.
   Only unclear outcomes (network error, timeout, 5xx, 429, an unreadable or
   captive-portal reply) are retried, with exponential backoff capped at 60
   seconds and full jitter. A clear refusal is never retried; it is shown to a
   person.
4. **An honest connection state.** A real request to `/api/ping` (204, no
   database) decides the state; `navigator.onLine` is only a hint to check
   sooner. Offline is declared after two failed checks, recovery after one
   success, so one dropped packet does not flash a warning. A captive portal's
   200 page does not count as online.
5. **Visible state.** A banner says what still works and where the sales are
   (no Wi-Fi, slow, sending, all sent), and a list shows every waiting order.
   Orders a person must see (refused, or saved at a different total than the
   iPad showed) get their own alert and a two-step Remove, because removing is
   the only way to lose the record.
6. **A shift cannot close with unsent orders.** Clock out is disabled, with a
   "Send them now" button, while orders from that shift are waiting. A queued
   sale carries its shift id, so it is credited to the right student even if the
   register changed hands meanwhile; the server accepts a claimed shift only if
   it is open and on this iPad's crew.
7. **Everything else fails calmly.** Other server actions (PIN, clock out,
   inventory, add a teacher, switch worker) go through `attempt()`, which turns a
   throw or a 15-second silence into a message and keeps the screen, instead of
   the error page. Inventory ticks that never saved are rolled back. The print
   poll pauses while offline so a hung poll cannot freeze the server-action
   queue.

## What this does not do

- **A page cannot be loaded or reloaded while offline.** Without a service worker
  there is nothing to serve it. The order flow itself is client-side, so a
  cart that is already on the order screen keeps working, and queued orders
  survive a reload and send on the next load. Guided Access and Auto-Lock
  Never keep the iPad on that screen all shift.
- **Signing in and clocking out need the server** (PIN check, server clock for
  hours). They say so plainly and try again; hours keep counting until the
  clock-out reaches the server.
- **A service worker is an enhancement, not a dependency.** If added later it may
  cache static assets and an offline fallback page, never authenticated pages.
- Safari may clear script-written storage for a site not used for seven days. The
  cart is used daily and the queue drains within minutes of Wi-Fi returning; the
  app asks the browser for persistent storage anyway (`navigator.storage.persist()`).

## Sources

- AWS Builders' Library, [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/): set a timeout on every remote call, retry only transient failures, cap exponential backoff, add jitter.
- IETF HTTPAPI working group, [The Idempotency-Key HTTP Header Field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) (a draft): a client-generated unique key makes POST fault tolerant.
- MDN, [Navigator.onLine](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine): `false` means offline, `true` does not prove internet access, so check for real.
- WebKit, [Updates to Storage Policy](https://webkit.org/?p=14403) and MDN, [Storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria): IndexedDB eviction rules and `navigator.storage.persist()`.
- Apple Developer Forums, [Services Worker in WKWebView](https://developer.apple.com/forums/thread/745615) and [WebKit bug 206741](https://bugs.webkit.org/show_bug.cgi?id=206741): service workers are not supported in `WKWebView` without special entitlements. Bluefy's own behaviour was not confirmed, so the design assumes none.
- Outbox pattern guidance (stable key across retries, full jitter, park orders that can never succeed, one drainer at a time): [outbox_queue](https://pub.dev/packages/outbox_queue) and [TanStack offline transactions](https://app.unpkg.com/@tanstack/offline-transactions@1.0.42/files/skills/offline/SKILL.md).

## Consequences

- A sale taken with no connection, with a lost response, or with the endpoint
  unreachable is recorded exactly once, and the student always sees where it is.
  Pinned by `tests/offline-queue.test.ts`, `tests/offline-network.test.ts` and
  `tests/e2e/offline.spec.ts`.
- `completeOrder` is no longer a server action; the logic lives in
  `src/lib/complete-order.ts` behind the route.
- Each iPad now holds a small amount of sale data until it is confirmed saved.
  It is the same data the server records, in the browser the cart already uses,
  and is deleted when confirmed.
