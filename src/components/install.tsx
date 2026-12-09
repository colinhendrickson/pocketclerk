"use client";

/**
 * Install prompts (PWA). Two surfaces share one live reading of the device:
 *   - InstallGate: before administrator sign-in, asks to install first.
 *   - InstallOnboarding: a card on Admin home, gone once the app is installed.
 * Detection lives in `@/lib/pwa-install`; this file only reads the browser.
 * The student cart is deliberately not gated: the cart's iPad runs in Bluefy
 * (docs/IPAD_SETUP.md), which cannot install web apps.
 */

import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  detectBrowser,
  detectPlatform,
  installInstructions,
  installState,
  type BrowserFamily,
  type InstallState,
  type Platform,
} from "@/lib/pwa-install";

/** Chromium's install event; not in lib.dom. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const REMEMBER_KEY = "pocketclerk:installed";
const DISMISS_KEY = "pocketclerk:install-dismissed";

/**
 * Held at module level because `beforeinstallprompt` can fire before any
 * component has mounted, and fires only once per page load.
 */
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function remembered(): boolean {
  try {
    return window.localStorage.getItem(REMEMBER_KEY) === "1";
  } catch {
    return false;
  }
}
function remember() {
  try {
    window.localStorage.setItem(REMEMBER_KEY, "1");
  } catch {
    // Storage can be blocked; the live signals still work.
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    remember();
    notify();
  });
}

interface InstallEnv {
  /** False until the browser has been read, so the server render matches. */
  ready: boolean;
  state: InstallState;
  platform: Platform;
  browser: BrowserFamily;
  canPrompt: boolean;
  promptInstall: () => Promise<void>;
}

const SERVER_ENV: InstallEnv = {
  ready: false,
  state: "browser",
  platform: "desktop",
  browser: "other",
  canPrompt: false,
  promptInstall: async () => {},
};

function readEnv(): Omit<InstallEnv, "promptInstall"> {
  const media = (query: string) => window.matchMedia(query).matches;
  const state = installState({
    standalone: media("(display-mode: standalone)"),
    otherAppMode:
      media("(display-mode: fullscreen)") ||
      media("(display-mode: minimal-ui)") ||
      media("(display-mode: window-controls-overlay)"),
    iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    androidReferrer: document.referrer.startsWith("android-app://"),
    rememberedInstall: remembered(),
  });
  // Running as the app proves this origin is installed here; a Chromium
  // browser tab shares storage, so it can say so later.
  if (state === "installed") remember();
  return {
    ready: true,
    state,
    platform: detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
    browser: detectBrowser(navigator.userAgent),
    canPrompt: deferredPrompt !== null,
  };
}

function useInstallEnv(): InstallEnv {
  const [env, setEnv] = useState<InstallEnv>(SERVER_ENV);

  const promptInstall = useCallback(async () => {
    const event = deferredPrompt;
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice;
    // A prompt can be used once. Accepting fires `appinstalled`.
    deferredPrompt = null;
    if (choice.outcome === "accepted") remember();
    notify();
  }, []);

  useEffect(() => {
    const refresh = () => setEnv({ ...readEnv(), promptInstall });
    refresh();
    listeners.add(refresh);
    // The window can switch into the app display mode while open.
    const queries = [
      "(display-mode: standalone)",
      "(display-mode: fullscreen)",
      "(display-mode: minimal-ui)",
      "(display-mode: window-controls-overlay)",
    ].map((query) => window.matchMedia(query));
    queries.forEach((q) => q.addEventListener("change", refresh));
    return () => {
      listeners.delete(refresh);
      queries.forEach((q) => q.removeEventListener("change", refresh));
    };
  }, [promptInstall]);

  return env;
}

function StepList({ env }: { env: InstallEnv }) {
  const instructions = installInstructions(env.platform, env.browser, env.canPrompt);
  return (
    <div className="flex flex-col gap-3">
      {instructions.canInstall && env.canPrompt ? (
        <button
          type="button"
          onClick={() => void env.promptInstall()}
          className="btn btn-primary"
        >
          <Download size={18} aria-hidden="true" />
          Install PocketClerk
        </button>
      ) : null}
      <ol className="flex list-decimal flex-col gap-1 pl-6" data-testid="install-steps">
        {instructions.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

export interface InstallGateProps {
  children: React.ReactNode;
}

/**
 * Wraps the sign-in card. Server render and no-JS show the sign-in form as
 * usual. In a browser tab it swaps in the install request, which can be
 * skipped for this visit ("Continue in the browser") and asks again next time.
 * Inside the installed app it renders the form and nothing else.
 */
export function InstallGate({ children }: InstallGateProps) {
  const env = useInstallEnv();
  const [skipped, setSkipped] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    try {
      setSkipped(window.sessionStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      // Treated as not skipped.
    }
  }, []);

  function skip() {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Still skips for this render.
    }
    setSkipped(true);
  }

  if (!env.ready || env.state === "installed" || skipped) return <>{children}</>;

  if (env.state === "installed-elsewhere" && !showSteps) {
    const where = installInstructions(env.platform, env.browser).where;
    return (
      <div className="flex flex-col gap-4" data-testid="install-gate" data-install-state="installed-elsewhere">
        <div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">Open the installed app</h1>
        </div>
        <p className="max-w-prose">
          PocketClerk is already installed on this device. Open it from {where} to sign in there.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={skip} className="btn btn-outline">
            Continue in the browser
          </button>
          <button type="button" onClick={() => setShowSteps(true)} className="btn btn-ghost">
            Show install steps again
          </button>
        </div>
      </div>
    );
  }

  const instructions = installInstructions(env.platform, env.browser, env.canPrompt);
  return (
    <div className="flex flex-col gap-4" data-testid="install-gate" data-install-state="browser">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Install PocketClerk first</h1>
      </div>
      <p className="max-w-prose">
        PocketClerk opens like any other app when it is installed: full screen, one tap away on{" "}
        {instructions.where}. Install it, then open it from there to sign in.
      </p>
      <StepList env={env} />
      <button type="button" onClick={skip} className="btn btn-outline sm:self-start">
        Not now, continue in the browser
      </button>
    </div>
  );
}

/**
 * Admin home onboarding. Shown only while the app is not installed on this
 * device; once it is (or when running as the app), the steps are removed
 * entirely rather than ticked off.
 */
export function InstallOnboarding() {
  const env = useInstallEnv();

  if (!env.ready || env.state === "installed") return null;

  if (env.state === "installed-elsewhere") {
    return (
      <p
        data-testid="install-onboarding"
        data-install-state="installed-elsewhere"
        className="rounded-box border border-base-300 bg-base-100 p-4"
      >
        PocketClerk is installed on this device. For the best experience, open it from{" "}
        {installInstructions(env.platform, env.browser).where} instead of this browser tab.
      </p>
    );
  }

  return (
    <section
      data-testid="install-onboarding"
      data-install-state="browser"
      aria-labelledby="install-heading"
      className="flex flex-col gap-3 rounded-box border border-info/50 bg-base-100 p-4"
    >
      <h2 id="install-heading" className="text-xl font-extrabold">
        Install PocketClerk on this device
      </h2>
      <StepList env={env} />
    </section>
  );
}
