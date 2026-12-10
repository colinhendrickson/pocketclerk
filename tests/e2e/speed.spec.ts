import { expect, test } from "@playwright/test";

import { pairDevice, signInAsAdmin } from "./helpers";

/**
 * The speed rule keeps visited screens in the browser's router cache for a
 * minute (next.config.ts, docs/SPEED.md). This proves the cache never hides a
 * write: Today's orders is opened and cached, an order is rung up, and the list
 * must show it on the next visit.
 *
 * Assumes a seeded database (`pnpm seed`). Every seeded PIN is 1234.
 */
test("a cached Today's orders still shows the order just rung up", async ({ page }) => {
  await pairDevice(page);
  await page.goto("/cart");
  await page.locator('a[href^="/pin/"]').first().click();
  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/shift$/, { timeout: 20_000 });

  async function orderCount() {
    await page.getByRole("button", { name: /Today.s orders/i }).click();
    await expect(page).toHaveURL(/\/shift\/orders$/);
    const text = await page.locator("main").innerText();
    await page.goBack();
    await expect(page).toHaveURL(/\/shift$/);
    return Number(/Total orders\s+(\d+)/.exec(text)?.[1]);
  }

  const before = await orderCount();

  await page.getByRole("button", { name: /Start classroom order/i }).click();
  await page.locator("button:has(.card-body)").first().click();
  await page.getByRole("button", { name: /Add one Coffee$/i }).first().click();
  await page.getByRole("button", { name: /Go to payment/i }).click();
  await page.getByRole("button", { name: /^\$5/ }).click();
  await page.getByRole("button", { name: /Change given/i }).click();
  await expect(page.getByRole("heading", { name: /Change given/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /Back to your shift/i }).click();
  await expect(page).toHaveURL(/\/shift$/);

  expect(await orderCount()).toBe(before + 1);
});

test("the tapped admin link lights up before the page arrives", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin");
  const link = page.locator('#admin-nav a[href="/admin/orders"]');
  await page.route("**/admin/orders*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await link.evaluate((el) => (el as HTMLElement).click());
  await expect(link).toHaveAttribute("aria-current", "page", { timeout: 500 });
  await expect(page).toHaveURL(/\/admin\/orders$/, { timeout: 10_000 });
});
