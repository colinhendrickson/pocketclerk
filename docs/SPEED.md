# Speed

Colin's speed rule (2026-12-10, every app): as fast as Lime or faster. Taps respond in under 100 ms, visited
tabs and routes reopen at once, no fades on tab swaps, long lists are cheap, data is cached and refreshed, and
every PR cites before and after numbers. The shared rule is `docs/APP_SPEED.md` in the homelab repo.

## How PocketClerk meets it

| Rule | What the app does |
|---|---|
| Visited screens reopen at once | `experimental.staleTimes.dynamic = 60` in `next.config.ts`. A screen opened in the last minute comes from the browser's router cache, so a repeat tap or Back needs no server trip. |
| A write is never hidden by the cache | Every server action that changes data calls `revalidatePath` or sets a cookie, which clears the whole router cache. `tests/e2e/speed.spec.ts` proves Today's orders shows an order rung up after the list was cached. |
| Taps respond in under 100 ms | The tapped admin link and the tapped student tile show their pressed state in the same frame (`AdminNav`, `BigButton busy`), then the route follows. About 10 to 50 ms measured. |
| No fades or view transitions on tab swaps | None exist. Do not add them. DESIGN.md allows motion only in response to a tap. |
| Long lists | `.cv-auto` (`globals.css`) applies `content-visibility: auto` with an intrinsic size. Used on the pay-period history, the one list that grows without bound. Order, student and receipt tables are bounded by a day or a class and use table rows, which `content-visibility` does not suit. |
| Cached data, background refresh | Router cache as above. Images are static icons; there are no remote images. |
| Lookups only near the screen | Not applicable: no per-card lookups exist. |

Not done, on purpose: `loading.tsx` skeletons. React holds a revealed Suspense fallback for about 300 ms, so on
this fast server a skeleton made the screen arrive later (about 330 ms against about 135 ms measured). The
pressed state gives the same instant feedback without the delay.

## Measuring

Production build, throttled CPU (4x) for phone and iPad, none for desktop:

```bash
pnpm build && pnpm start
DATABASE_URL=... SESSION_SECRET=... node scripts/speed/admin.mjs before
node scripts/speed/student.mjs before
```

Set `CHROMIUM_PATH` if Playwright's own browser is not installed. Measured with the database behind a 10 ms
each-way delay (about 20 ms round trip) to stand in for a hosted database. Tap time is `pointerdown` to the
frame where the new path is on screen.

## Numbers (2026-12-10, p50 unless noted)

| Measure | Before | After |
|---|---|---|
| Admin repeat tab tap, phone (4x CPU) | 180 ms | 93 ms |
| Admin repeat tab tap, desktop | 130 ms | 29 ms |
| Student dashboard repeat tap, phone (4x CPU) | 234 ms | 47 ms |
| Student dashboard repeat tap, iPad (4x CPU) | 245 ms | 58 ms |
| Student dashboard repeat tap, desktop | 198 ms | 30 ms |
| Tapped control shows pressed state, phone | none | 21 to 49 ms |
| Back | 9 to 36 ms | 13 to 42 ms |
| Cold load requests (admin phone, admin desktop, student) | 15, 33, 24 | 15, 33, 24 |
| Cold load transfer (admin, student) | 224 to 240 KB, 213 KB | unchanged |
| First visit to a screen (admin phone, student iPad) | 239 ms, 287 ms | 244 ms, 343 ms |

Still over the bar: the first visit to a screen (it needs the server), and the PIN submit (about 500 to 700 ms,
it hashes the PIN on purpose). Worst case on a throttled phone is 290 ms when the minute-long cache has expired.

## Kit adoption check (2026-12-10)

Settings, Recently Deleted, error reports, shortcuts and autosave added. Production build, local database, three
alternating runs each of main and the branch, median shown. Phone is 4x CPU throttle, desktop is none.

| Measure | main | with kit |
|---|---|---|
| Admin repeat tab tap, phone | 63 ms | 75 ms |
| Admin repeat tab tap, desktop | 30 ms | 29 ms |
| Admin first tap to a new screen, phone | 116 ms | 146 ms (122 to 262, noisy) |
| Admin first tap, desktop | 30 ms | 31 ms |
| Back, phone | 33 ms | 36 ms |
| Cold load requests (admin phone, desktop, student) | 16, 34, 25 | 17, 35, 26 |
| Cold load transfer (admin, student) | 225 to 241 KB, 213 KB | 230 to 247 KB, 217 KB |
| First contentful paint, admin phone | 240 ms | 288 ms (noisy, 216 to 380) |

Taps stay under 100 ms on phone and desktop for repeat visits. The two new menu links are not prefetched (`prefetch={false}`):
prefetching them added four requests to every cold load. The added cost is one JavaScript chunk and the inline first-paint
script for text size.
