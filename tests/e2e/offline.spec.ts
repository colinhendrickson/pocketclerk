import { expect, test, type Page } from "@playwright/test";

import { database, pairDevice } from "./helpers";

/**
 * The cart on bad Wi-Fi. A sale taken with no connection, with a lost
 * response, or with the order endpoint unreachable must still be recorded
 * exactly once, and the student must see what is happening.
 *
 * The browser's network is cut with `context.setOffline` and `page.route`,
 * which is what a spotty classroom looks like to the page. Assumes a seeded
 * database (`pnpm seed`). Every seeded PIN is 1234.
 */

async function orderCount(): Promise<number> {
  const sql = database();
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM orders`;
  await sql.end();
  return row.n;
}

async function clockIn(page: Page) {
  await pairDevice(page);
  await page.goto("/cart");
  await page.locator('a[href^="/pin/"]').first().click();
  for (const digit of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/shift$/, { timeout: 20_000 });
}

/** Everything up to the last tap: a coffee, paid with a five. */
async function readyToPay(page: Page) {
  await page.getByRole("button", { name: /Start classroom order/i }).click();
  await page.locator("button:has(.card-body)").first().click();
  await page.getByRole("button", { name: /Add one Coffee$/i }).first().click();
  const another = page.getByRole("button", { name: "Add another item" });
  if (await another.isVisible()) await another.click();
  await page.getByRole("button", { name: /Go to payment/i }).click();
  await page.getByRole("button", { name: /^\$5/ }).click();
}

test.describe("bad Wi-Fi", () => {
  test("sales taken with no connection are kept, then sent once when it returns", async ({
    page,
    context,
  }) => {
    await clockIn(page);
    const before = await orderCount();

    await readyToPay(page);
    await context.setOffline(true);

    await test.step("the first sale is saved on the iPad", async () => {
      await page.getByRole("button", { name: /Change given/i }).click();
      await expect(page.getByRole("heading", { name: /Change given/ })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible();
      await expect(page.getByText(/No Wi-Fi\. 1 order saved on this iPad/)).toBeVisible();
      expect(await orderCount()).toBe(before);
    });

    await test.step("the cart keeps working: a second sale", async () => {
      await page.getByRole("button", { name: /Done, next order/i }).click();
      await page.locator("button:has(.card-body)").first().click();
      await page.getByRole("button", { name: /Add one Coffee$/i }).first().click();
      const another = page.getByRole("button", { name: "Add another item" });
      if (await another.isVisible()) await another.click();
      await page.getByRole("button", { name: /Go to payment/i }).click();
      await page.getByRole("button", { name: /^\$5/ }).click();
      await page.getByRole("button", { name: /Change given/i }).click();
      await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(/No Wi-Fi\. 2 orders saved on this iPad/)).toBeVisible();
    });

    await test.step("both are recorded, once each, when the Wi-Fi returns", async () => {
      await context.setOffline(false);
      await expect.poll(orderCount, { timeout: 40_000 }).toBe(before + 2);
      await expect(page.getByText(/saved on this iPad/).first()).toBeHidden({ timeout: 40_000 });
      // Nothing is sent a second time.
      await page.waitForTimeout(3_000);
      expect(await orderCount()).toBe(before + 2);
    });
  });

  test("a lost response never counts the sale twice", async ({ page }) => {
    await clockIn(page);
    const before = await orderCount();

    // The server records the sale, then the answer is lost on the way back.
    let calls = 0;
    await page.route("**/api/orders", async (route) => {
      calls += 1;
      const response = await route.fetch();
      if (calls === 1) await route.abort("connectionreset");
      else await route.fulfill({ response });
    });

    await readyToPay(page);
    await page.getByRole("button", { name: /Change given/i }).click();
    await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible({
      timeout: 20_000,
    });

    // The retry reaches the server with the same order id and is recognised.
    await expect.poll(() => calls, { timeout: 40_000 }).toBeGreaterThanOrEqual(2);
    await expect(page.getByText(/saved on this iPad/).first()).toBeHidden({ timeout: 40_000 });
    expect(await orderCount()).toBe(before + 1);
  });

  test("a shift cannot be closed while its orders are still unsent", async ({ page }) => {
    await clockIn(page);
    const before = await orderCount();

    let blocked = true;
    await page.route("**/api/orders", (route) => (blocked ? route.abort("connectionreset") : route.continue()));

    await readyToPay(page);
    await page.getByRole("button", { name: /Change given/i }).click();
    await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: /Back to your shift/i }).click();
    await expect(page).toHaveURL(/\/shift$/);

    await page.goto("/shift/clock-out");
    await expect(page.getByRole("button", { name: "Send your orders first" })).toBeDisabled();
    await expect(page.getByText(/saved on this iPad but not sent yet/)).toBeVisible();

    blocked = false;
    await page.getByRole("button", { name: "Send them now" }).click();
    await expect.poll(orderCount, { timeout: 40_000 }).toBe(before + 1);
    await expect(page.getByRole("button", { name: "Send your orders first" })).toBeHidden({
      timeout: 20_000,
    });
  });

  test("a refused sale is shown to a person, not lost", async ({ page }) => {
    await clockIn(page);
    // The shift was closed before the sale could be sent: the server says no_shift.
    await page.route("**/api/orders", (route) =>
      route.fulfill({ json: { ok: false, error: "insufficient" } }),
    );
    await readyToPay(page);
    await page.getByRole("button", { name: /Change given/i }).click();
    await expect(page.getByText("That is not enough money for this order. Count it again.")).toBeVisible({
      timeout: 20_000,
    });
  });

  test("the order endpoint refuses what it should", async ({ page }) => {
    await pairDevice(page);
    const A = "00000000-0000-4000-8000-00000000000a";
    const B = "00000000-0000-4000-8000-00000000000b";
    const order = {
      orderId: A,
      teacherId: B,
      paymentMethod: "cash",
      receivedCents: 1000,
      lines: [{ menuItemId: B, qty: 1, addonIds: [] }],
    };
    const post = (headers: Record<string, string>, data: unknown) =>
      page.request.post("/api/orders", { headers: { "content-type": "application/json", ...headers }, data });

    // A retry of one sale can never be recorded as another.
    expect((await post({ "idempotency-key": B }, order)).status()).toBe(400);
    expect((await post({}, order)).status()).toBe(400);
    // Another site cannot post a sale with this iPad's cookie.
    expect((await post({ "idempotency-key": A, "sec-fetch-site": "cross-site" }, order)).status()).toBe(403);
    // A shift this iPad is not working is refused, with a clear answer rather than a crash.
    const refused = await post({ "idempotency-key": A }, { ...order, shiftId: B });
    expect(await refused.json()).toEqual({ ok: false, error: "no_shift" });
  });

  test("a very slow connection gives up waiting, keeps the sale, and sends it later", async ({ page }) => {
    await clockIn(page);
    const before = await orderCount();

    let slow = true;
    await page.route("**/api/orders", async (route) => {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 15_000));
      await route.continue().catch(() => {});
    });

    await readyToPay(page);
    const started = Date.now();
    await page.getByRole("button", { name: /Change given/i }).click();
    await expect(page.getByText("Saving…")).toBeVisible();
    // The student is not left waiting: after the deadline the sale is kept on the iPad.
    await expect(page.getByText("Saved on this iPad. It sends when the Wi-Fi is back.")).toBeVisible({
      timeout: 20_000,
    });
    expect(Date.now() - started).toBeLessThan(14_000);

    slow = false;
    await expect.poll(orderCount, { timeout: 60_000 }).toBe(before + 1);
  });
});
