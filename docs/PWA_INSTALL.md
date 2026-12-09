# Installing PocketClerk as an app

Colin's rule (2026-12-09): before sign-in, an app that is not running as an installed PWA asks to be installed first; onboarding hides the install steps once it is installed. Detection must be accurate.

## What happens

| Where | Browser tab | Installed app |
|---|---|---|
| Administrator sign-in (`/admin/sign-in`) | "Install PocketClerk first", with this device's steps. "Not now, continue in the browser" skips it for this visit only. | Sign-in form, no request |
| Admin home (`/admin`) | Card "Install PocketClerk on this device" above the setup checklist | Card removed entirely |
| Student cart (`/cart` and below) | Never gated | Never gated |

The cart is never gated because the cart's iPad runs in Bluefy (see `IPAD_SETUP.md`), which cannot install web apps. The request is a request, not a wall: Firefox on a computer cannot install at all, and staff must always be able to get in.

## How "installed" is decided

Code: `src/lib/pwa-install.ts` (pure, unit tested) and `src/components/install.tsx` (reads the browser).

| Signal | Covers |
|---|---|
| `display-mode: standalone` | Android Chrome, desktop Chrome and Edge, Safari 17+ |
| `display-mode: fullscreen`, `minimal-ui`, `window-controls-overlay` | Other app windows |
| `navigator.standalone === true` | iOS home-screen apps, older iOS |
| `document.referrer` starts with `android-app://` | Android trusted web activity |
| `appinstalled` event, remembered in localStorage | A browser tab that did the install. A hint only: it shows "open the installed app" instead of the steps, with a way back to the steps, because the app can be uninstalled later. |

Install button: Chromium's `beforeinstallprompt` is captured at module load and used for a real Install button. Without it (iOS, Safari, Firefox, or a browser that did not offer it) the steps are shown instead.

## Checks

- Unit: `tests/pwa-install.test.ts` (every platform and signal).
- Browser: `tests/e2e/install-gate.spec.ts` emulates iPhone Safari, Android Chrome, desktop Chrome and Firefox, and the installed state (`navigator.standalone`, CDP `display-mode`).
- Emulation is not a device. Before a release that changes this, check once on a real iPhone (Safari: Share, Add to Home Screen, open from the home screen: no request), a real Android phone (Chrome: Install button, installed app: no request) and a desktop Chrome or Edge (Install: no request in the app window; uninstall: request returns).

Screenshots: `docs/screenshots/install-*.png`.
