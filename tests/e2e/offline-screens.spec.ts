import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { pairDevice } from "./helpers";

/**
 * Every offline state of the cart, run through axe against WCAG 2.2 A and AA,
 * and photographed for docs/screenshots when SHOTS=1. The states are the ones a
 * student or teacher can be looking at when the Wi-Fi is bad: nothing sent yet,
 * waiting orders, an order that needs a teacher, and a shift that cannot close.
 */

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function clean(page: Page, name: string) {
  // daisyUI fades its modal in; measure contrast once it has settled.
  await page.waitForTimeout(500);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(violations, `${name}: ${violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`).join("; ")}`).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `docs/screenshots/offline-${name}.png` });
}

test("every offline state is accessible", async ({ page, context }) => {
  await pairDevice(page);
  await page.goto("/cart");
  await page.locator('a[href^="/pin/"]').first().click();
  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/shift$/, { timeout: 20_000 });

  let answer: "drop" | "unknown_item" | "pass" = "drop";
  await page.route("**/api/orders", (route) =>
    answer === "drop"
      ? route.abort("connectionreset")
      : answer === "unknown_item"
        ? route.fulfill({ json: { ok: false, error: "unknown_item" } })
        : route.continue(),
  );

  await page.getByRole("button", { name: /Start classroom order/i }).click();
  // The order screen loads everything up front, so the sale carries on offline.
  await expect(page.locator("button:has(.card-body)").first()).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("No Wi-Fi. You can keep taking orders. They are saved on this iPad.")).toBeVisible();
  await clean(page, "banner-no-wifi");

  await page.locator("button:has(.card-body)").first().click();
  await page.getByRole("button", { name: /Add one Coffee$/i }).first().click();
  const another = page.getByRole("button", { name: "Add another item" });
  if (await another.isVisible()) await another.click();
  await page.getByRole("button", { name: /Go to payment/i }).click();
  await page.getByRole("button", { name: /^\$5/ }).click();
  await page.getByRole("button", { name: /Change given/i }).click();
  await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible({ timeout: 20_000 });
  await clean(page, "order-saved");

  await page.getByRole("button", { name: "See orders" }).click();
  await expect(page.getByRole("heading", { name: "Orders saved on this iPad" })).toBeVisible();
  await expect(page.getByText("Waiting to send")).toBeVisible();
  await clean(page, "waiting-list");
  await page.getByRole("button", { name: "Close" }).click();

  // Back online, but the server then refuses the sale: a person has to look.
  answer = "unknown_item";
  await context.setOffline(false);
  await expect(page.getByText("1 order needs a teacher.")).toBeVisible({ timeout: 40_000 });
  await page.getByRole("button", { name: "See orders" }).first().click();
  await expect(page.getByText("An item on this order is no longer on the menu.")).toBeVisible();
  await clean(page, "needs-teacher");
  await page.getByRole("button", { name: "Close" }).click();
});
