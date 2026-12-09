import { expect, test, type Page } from "@playwright/test";

import { signInAsAdmin } from "./helpers";

/**
 * The install request before sign-in, and the install card in onboarding.
 *
 * The cart's own iPad runs in Bluefy and is never gated, so the student side is
 * checked too. Devices are emulated: user agent and touch for the platform,
 * `navigator.standalone` for iOS home-screen apps, and CDP's emulated
 * `display-mode` media feature for Android and desktop. Real-device passes
 * are listed in docs/PWA_INSTALL.md and are not replaced by these.
 */

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  desktopFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

/**
 * Makes `(display-mode: standalone)` match, the way an installed app's window
 * does. Done in the page rather than with CDP's emulated media feature: CDP
 * support for `display-mode` differs between Chromium builds, and CI failed on
 * it while a local build passed. The app only reads `matches` and listens for
 * `change`, which is all this provides.
 */
async function emulateDisplayMode(page: Page, mode: "standalone" | "browser") {
  if (mode === "browser") return;
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (!/display-mode:\s*standalone/.test(query)) return original(query);
      return {
        matches: true,
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      } as MediaQueryList;
    };
  });
}

const gate = (page: Page) => page.getByTestId("install-gate");
const signInForm = (page: Page) => page.getByRole("button", { name: "Email me a sign-in code" });

test.describe("sign-in install request", () => {
  test.describe("iPhone in Safari", () => {
    test.use({ userAgent: UA.iphone, hasTouch: true, isMobile: true });

    test("asks to install, with the Share steps, before the form", async ({ page }) => {
      await page.goto("/admin/sign-in");
      await expect(gate(page)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Install PocketClerk first" })).toBeVisible();
      await expect(page.getByTestId("install-steps")).toContainText("Add to Home Screen");
      await expect(signInForm(page)).toHaveCount(0);
    });

    test("does not ask inside the home-screen app (navigator.standalone)", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "standalone", { value: true });
      });
      await page.goto("/admin/sign-in");
      await expect(signInForm(page)).toBeVisible();
      await expect(gate(page)).toHaveCount(0);
    });
  });

  test.describe("Android in Chrome", () => {
    test.use({ userAgent: UA.android, hasTouch: true, isMobile: true });

    test("asks to install, and offers the real Install button when the browser does", async ({
      page,
    }) => {
      await page.goto("/admin/sign-in");
      await expect(gate(page)).toBeVisible();
      await expect(page.getByRole("button", { name: "Install PocketClerk" })).toHaveCount(0);

      await page.evaluate(() => {
        const event = new Event("beforeinstallprompt", { cancelable: true });
        Object.assign(event, {
          prompt: async () => {
            (window as unknown as { __prompted: boolean }).__prompted = true;
          },
          userChoice: Promise.resolve({ outcome: "dismissed" }),
        });
        window.dispatchEvent(event);
      });
      await page.getByRole("button", { name: "Install PocketClerk" }).click();
      expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
    });

    test("does not ask inside the installed app (display-mode standalone)", async ({ page }) => {
      await emulateDisplayMode(page, "standalone");
      await page.goto("/admin/sign-in");
      await expect(signInForm(page)).toBeVisible();
      await expect(gate(page)).toHaveCount(0);
    });
  });

  test.describe("desktop Chrome", () => {
    test.use({ userAgent: UA.desktopChrome });

    test("asks to install, and Continue in the browser shows the form for this visit", async ({
      page,
    }) => {
      await page.goto("/admin/sign-in");
      await expect(gate(page)).toBeVisible();
      await page.getByRole("button", { name: "Not now, continue in the browser" }).click();
      await expect(signInForm(page)).toBeVisible();

      // Same visit: stays skipped. A new visit (new session) asks again.
      await page.reload();
      await expect(signInForm(page)).toBeVisible();
    });

    test("does not ask in the installed app window", async ({ page }) => {
      await emulateDisplayMode(page, "standalone");
      await page.goto("/admin/sign-in");
      await expect(signInForm(page)).toBeVisible();
      await expect(gate(page)).toHaveCount(0);
    });

    test("after appinstalled, points at the installed app instead of the steps", async ({
      page,
    }) => {
      await page.goto("/admin/sign-in");
      // Wait for hydration: the listener only exists once the page has loaded its script.
      await expect(gate(page)).toBeVisible();
      await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
      await expect(gate(page)).toHaveAttribute("data-install-state", "installed-elsewhere");
      await expect(gate(page)).toContainText("already installed");
    });
  });

  test.describe("desktop Firefox", () => {
    test.use({ userAgent: UA.desktopFirefox });

    test("says plainly that this browser cannot install, and still lets staff continue", async ({
      page,
    }) => {
      await page.goto("/admin/sign-in");
      await expect(page.getByTestId("install-steps")).toContainText("cannot install web apps");
      await page.getByRole("button", { name: "Not now, continue in the browser" }).click();
      await expect(signInForm(page)).toBeVisible();
    });
  });
});

test.describe("onboarding install card", () => {
  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test.describe("in a browser tab", () => {
    test.use({ userAgent: UA.desktopChrome });

    test("shows the install steps on Admin home", async ({ page }) => {
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: "Install PocketClerk on this device" })).toBeVisible();
    });
  });

  test.describe("in the installed app", () => {
    test.use({ userAgent: UA.desktopChrome });

    test("removes the install steps entirely", async ({ page }) => {
      await emulateDisplayMode(page, "standalone");
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: /Hello,/ })).toBeVisible();
      await expect(page.getByTestId("install-onboarding")).toHaveCount(0);
      await expect(page.getByText("Install PocketClerk on this device")).toHaveCount(0);
    });
  });
});

test("the student cart is never gated: the cart's iPad runs in Bluefy", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByTestId("install-gate")).toHaveCount(0);
});
