/**
 * Is PocketClerk running as an installed app, and if not, how does this device
 * install it? Pure functions only (no window, no React) so the detection can be
 * tested for every platform in node; the browser reads live in
 * `src/components/install.tsx`.
 *
 * Why several signals: no single one is right everywhere.
 *   - `display-mode` media queries are the standard, and cover Android Chrome,
 *     desktop Chrome and Edge, and Safari 17+.
 *   - `navigator.standalone` is the only signal on older iOS home-screen apps.
 *   - An Android trusted web activity opens with an `android-app://` referrer.
 *   - `appinstalled` fires in the browser tab that did the install, where the
 *     media queries still say "browser". We remember it so that tab does not
 *     ask again, but it is a hint only: the app can be uninstalled later.
 */

export type Platform = "ios" | "android" | "desktop";
export type BrowserFamily = "safari" | "chrome" | "edge" | "firefox" | "other";

/** What the page can see right now. All booleans come from the browser. */
export interface InstallSignals {
  /** matchMedia("(display-mode: standalone)") */
  standalone: boolean;
  /** matchMedia for fullscreen, minimal-ui or window-controls-overlay. */
  otherAppMode: boolean;
  /** `navigator.standalone === true` (iOS only; undefined elsewhere). */
  iosStandalone: boolean;
  /** `document.referrer` starts with `android-app://`. */
  androidReferrer: boolean;
  /** `appinstalled` fired on this origin before; a hint, never proof. */
  rememberedInstall: boolean;
}

/**
 * "installed": running as the installed app right now, so never ask.
 * "installed-elsewhere": in a browser tab, but this origin was installed here
 *   before (Chromium shares storage): point at the app instead of re-asking.
 * "browser": plain browser tab, ask for the install.
 */
export type InstallState = "installed" | "installed-elsewhere" | "browser";

export function installState(signals: InstallSignals): InstallState {
  if (
    signals.standalone ||
    signals.otherAppMode ||
    signals.iosStandalone ||
    signals.androidReferrer
  ) {
    return "installed";
  }
  return signals.rememberedInstall ? "installed-elsewhere" : "browser";
}

export function detectPlatform(userAgent: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  // iPadOS 13+ asks for the desktop site and reports itself as a Mac, but a
  // Mac has no touch screen.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "desktop";
}

export function detectBrowser(userAgent: string): BrowserFamily {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return "edge";
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "firefox";
  if (/Chrome\/|CriOS\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "other";
}

export interface InstallInstructions {
  /** False where this browser cannot install a web app at all. */
  canInstall: boolean;
  /** Short name of where the app will appear, for the heading. */
  where: string;
  steps: string[];
}

/**
 * Steps for this device. `canPrompt` is true when the browser handed us a
 * `beforeinstallprompt` event, so an Install button works and the steps are
 * only the fallback.
 */
export function installInstructions(
  platform: Platform,
  browser: BrowserFamily,
  canPrompt = false,
): InstallInstructions {
  if (platform === "ios") {
    return {
      canInstall: true,
      where: "your home screen",
      steps: [
        "Tap the Share button, the square with an arrow pointing up.",
        "Scroll down and tap Add to Home Screen.",
        "Tap Add. PocketClerk is now on your home screen.",
        "Close this page and open PocketClerk from the home screen.",
      ],
    };
  }

  if (platform === "android") {
    return {
      canInstall: true,
      where: "your apps",
      steps:
        browser === "other"
          ? [
              "Open the browser menu.",
              "Tap Add to Home screen, or Install app.",
              "Confirm. PocketClerk is now in your apps.",
              "Open PocketClerk from your home screen.",
            ]
          : canPrompt
            ? [
                "Confirm when your browser asks. PocketClerk is now in your apps.",
                "Open PocketClerk from your home screen.",
              ]
            : [
                "Tap the menu, the three dots at the top right.",
                "Tap Install app, or Add to Home screen.",
                "Tap Install to confirm. PocketClerk is now in your apps.",
                "Open PocketClerk from your home screen.",
              ],
    };
  }

  // Desktop.
  if (browser === "firefox") {
    return {
      canInstall: false,
      where: "your computer",
      steps: [
        "Firefox on a computer cannot install web apps.",
        "Open this page in Chrome, Edge or Safari to install it.",
      ],
    };
  }
  if (browser === "safari") {
    return {
      canInstall: true,
      where: "your Dock",
      steps: [
        "In the menu bar, choose File, then Add to Dock.",
        "Click Add. PocketClerk is now in your Dock.",
        "Open PocketClerk from the Dock.",
      ],
    };
  }
  return {
    canInstall: browser === "chrome" || browser === "edge",
    where: "your computer",
    steps: canPrompt
      ? [
          "Confirm when your browser asks. PocketClerk opens in its own window.",
          "Next time, open PocketClerk from your apps or desktop.",
        ]
      : [
          browser === "edge"
            ? "Open the menu (three dots), then Apps, then Install this site as an app."
            : "Click the install icon at the right end of the address bar, or open the menu (three dots), then Cast, save and share, then Install page as app.",
          "Click Install to confirm. PocketClerk opens in its own window.",
          "Next time, open PocketClerk from your apps or desktop.",
        ],
  };
}
