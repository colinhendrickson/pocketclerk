import { describe, expect, it } from "vitest";

import {
  detectBrowser,
  detectPlatform,
  installInstructions,
  installState,
  type InstallSignals,
} from "@/lib/pwa-install";

/**
 * Real user-agent strings, one per device Colin's schools use. The install
 * request must never show inside the installed app, and must always show in a
 * browser tab, so every signal is checked on its own.
 */

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  // iPadOS 13+ in "desktop site" mode (the default).
  ipadSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  windowsFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

const none: InstallSignals = {
  standalone: false,
  otherAppMode: false,
  iosStandalone: false,
  androidReferrer: false,
  rememberedInstall: false,
};

describe("installState", () => {
  it("asks to install in a plain browser tab", () => {
    expect(installState(none)).toBe("browser");
  });

  it.each([
    ["display-mode standalone (Android, desktop, iOS 17+)", { standalone: true }],
    ["display-mode fullscreen or minimal-ui", { otherAppMode: true }],
    ["navigator.standalone (iOS home-screen app)", { iosStandalone: true }],
    ["android-app referrer (trusted web activity)", { androidReferrer: true }],
  ])("is installed when running as the app: %s", (_name, signal) => {
    expect(installState({ ...none, ...signal })).toBe("installed");
  });

  it("points at the app, not the steps, in a tab where it was installed before", () => {
    expect(installState({ ...none, rememberedInstall: true })).toBe("installed-elsewhere");
  });

  it("lets live signals beat the remembered hint", () => {
    expect(installState({ ...none, standalone: true, rememberedInstall: true })).toBe("installed");
  });
});

describe("detectPlatform", () => {
  it.each([
    [UA.iphoneSafari, 5, "ios"],
    [UA.iphoneChrome, 5, "ios"],
    [UA.ipadSafari, 5, "ios"],
    [UA.androidChrome, 5, "android"],
    [UA.macSafari, 0, "desktop"],
    [UA.windowsChrome, 0, "desktop"],
    [UA.windowsFirefox, 0, "desktop"],
  ] as const)("%s", (ua, touch, expected) => {
    expect(detectPlatform(ua, touch)).toBe(expected);
  });
});

describe("detectBrowser", () => {
  it.each([
    [UA.iphoneSafari, "safari"],
    [UA.iphoneChrome, "chrome"],
    [UA.androidChrome, "chrome"],
    [UA.macSafari, "safari"],
    [UA.windowsChrome, "chrome"],
    [UA.windowsEdge, "edge"],
    [UA.windowsFirefox, "firefox"],
    ["", "other"],
  ] as const)("%s", (ua, expected) => {
    expect(detectBrowser(ua)).toBe(expected);
  });
});

describe("installInstructions", () => {
  it("gives iOS the Share steps and no Install button path", () => {
    const result = installInstructions("ios", "safari");
    expect(result.canInstall).toBe(true);
    expect(result.steps[0]).toMatch(/Share/);
    expect(result.steps.join(" ")).toMatch(/Add to Home Screen/);
  });

  it("drops the menu steps when the browser offered an Install button", () => {
    expect(installInstructions("android", "chrome", true).steps.join(" ")).not.toMatch(/menu/);
    expect(installInstructions("desktop", "chrome", true).steps[0]).toMatch(/Confirm when your browser asks/);
  });

  it("falls back to the menu when there is no prompt", () => {
    expect(installInstructions("android", "chrome", false).steps.join(" ")).toMatch(/menu/);
    expect(installInstructions("desktop", "edge", false).steps.join(" ")).toMatch(/Apps/);
  });

  it("says so honestly where the browser cannot install", () => {
    const result = installInstructions("desktop", "firefox");
    expect(result.canInstall).toBe(false);
    expect(result.steps.join(" ")).toMatch(/Chrome, Edge or Safari/);
  });

  it("covers Safari on a Mac", () => {
    expect(installInstructions("desktop", "safari").steps[0]).toMatch(/Add to Dock/);
  });
});
