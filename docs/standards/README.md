# App standards in PocketClerk

Colin's picks of 2026-12-10 are one contract for every app: homelab
[`docs/APP_STANDARDS.md`](https://github.com/colinhendrickson/homelab/blob/main/docs/APP_STANDARDS.md), built once in the
shared kit at app-template `src/kit` (status table: `docs/standards/README.md` there). PocketClerk is a Next.js app on
daisyUI, so it follows the contract with copies of the kit's framework-free modules in `src/lib/kit/` and its own
daisyUI screens, not a copy of the React components. Setting names and storage keys are the kit's.

## Status

| Standard | PocketClerk | Where |
| --- | --- | --- |
| Settings | **Done.** Admin side, `/admin/settings`: Appearance, Privacy, About, in the kit's order | `src/app/(admin)/admin/settings` |
| Text size | **Done.** Slider, follows the device until moved, applied before first paint. Key `kit.settings.textScale` | `src/lib/kit/settings.ts`, `globals.css` |
| Forms (autosave) | **Done for admin forms.** Menu and expense edits save by themselves with a Saved status; add forms keep a local draft until the server confirms (`kit.draft.<form>`). A PIN is never kept | `src/lib/kit/autosave.ts`, `draft.ts` |
| Deletes (Recently Deleted) | **Done.** `/admin/recently-deleted` lists what was taken off in the last 7 days with Restore. Server side: `deactivated_at` on the six soft-delete tables. Nothing is hard-deleted, so after 7 days an item leaves the list but stays kept | `src/lib/recently-deleted.ts`, migration 0019 |
| Errors (anonymous report) | **Done.** Both error screens and uncaught errors send the class and a route template to `/api/report`; Settings has the off switch. Declared in `telemetry.yaml` | `src/lib/kit/report.ts`, `src/app/api/report` |
| Keyboard | **Done on the admin side.** `?` lists shortcuts, `g` then a letter navigates, never while typing | `src/lib/kit/admin-shortcuts.ts`, `src/components/kit/shortcut-help.tsx` |
| Accessibility (WCAG AA) | **Done.** axe at five sizes over every admin route, including both new pages | `tests/e2e/responsive.spec.ts` |
| Speed | **Within the bar** on taps (see `docs/SPEED.md`); cold load is one request and about 5 KB over | `docs/SPEED.md` |
| Theme, Motion, Haptics, Reduce Motion | Not adopted. The cart is one fixed look for students; the student screens keep DESIGN.md's rules | none |
| Search, Tabs, Onboarding, Share, Notifications, Lock, Help Ask box | Not adopted. Not in the assigned set for PocketClerk; the admin guide (`docs/`, `src/lib/help`) already covers help | none |
| Sign-in | Own admin email code today. The shared Authentik move is homelab's, owed | none |
| Offline | Already built for the order queue (ADR 0017); the kit's offline contract is met there | `docs/adr/0017-offline-order-queue.md` |
| Student screens | Untouched by this adoption except text scaling by `rem` and the error report. The PIN flow and the offline order queue did not change | none |

## Rules that stay true

- Motion is `transform` and `opacity` only. No new animation was added.
- Reports carry the app id, the event, a route template and an error class from a fixed list. Never a message, a name,
  a student id or a time. The route accepts nothing else (`tests/kit.test.ts`).
- Words come from `src/lib/kit/copy.ts`, in plain language.
- The kit modules in `src/lib/kit/` are copies: change the kit first, then bring the change here. Two differences are
  noted at the top of each file (`report.ts` reads the real path, `autosave.ts` picks storage lazily so Next can render
  it on the server). Both are worth taking back into the kit.
