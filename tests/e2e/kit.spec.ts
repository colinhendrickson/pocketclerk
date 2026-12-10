import { expect, test } from "@playwright/test";

import { database, signInAsAdmin } from "./helpers";

/**
 * The shared app kit (docs/standards/README.md): text size, anonymous error reports, keyboard shortcuts, Recently
 * Deleted and drafts on forms. axe over the two new pages at five sizes lives in responsive.spec.ts, which walks
 * every admin route.
 */

const stamp = Date.now();
const studentName = `E2E Kit ${stamp}`;
let studentId: string;

test.beforeAll(async () => {
  const sql = database();
  const [s] = await sql<{ id: string }[]>`
    INSERT INTO students (display_name, pin_hash, active) VALUES (${studentName}, 'unused', true) RETURNING id`;
  studentId = s.id;
  await sql.end();
});

test.afterAll(async () => {
  const sql = database();
  await sql`DELETE FROM students WHERE id = ${studentId}`;
  await sql.end();
});

test.beforeEach(async ({ page }) => {
  await signInAsAdmin(page);
});

test("text size: the slider scales the page, survives a reload, and goes back to the device's size", async ({ page }) => {
  await page.goto("/admin/settings");
  await page.waitForLoadState("networkidle");
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-text-scale", "custom");

  await page.getByRole("slider", { name: /text size/i }).fill("1.3");
  await expect(html).toHaveAttribute("data-text-scale", "custom");
  expect(await html.evaluate((el) => getComputedStyle(el).fontSize)).toBe("20.8px");

  await page.reload();
  // The first-paint script has already applied it by the time the page is interactive.
  await expect(html).toHaveAttribute("data-text-scale", "custom");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kit.settings") ?? "{}"));
  expect(saved.textScale).toBe(1.3);

  await page.getByRole("button", { name: "Match my device" }).click();
  await expect(html).not.toHaveAttribute("data-text-scale", "custom");
});

test("error reports: on by default, can be switched off, and the endpoint takes only the declared fields", async ({ page, request }) => {
  await page.goto("/admin/settings");
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("switch", { name: /anonymous error reports/i });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kit.settings") ?? "{}"));
  expect(saved.reports).toBe(false);
  await toggle.check();

  // Always 204, so a probe learns nothing; the unit test checks what is logged.
  const good = await request.post("/api/report", {
    data: { app: "pocketclerk", event: "client_error", route: "/admin/menu", error_class: "render" },
  });
  expect(good.status()).toBe(204);
  const bad = await request.post("/api/report", { data: { app: "pocketclerk", message: "Avery Smith" } });
  expect(bad.status()).toBe(204);
});

test("a crashed screen reports its class and route template, never the message", async ({ page }) => {
  const sent: string[] = [];
  await page.route("**/api/report", async (route) => {
    sent.push(route.request().postData() ?? "");
    await route.fulfill({ status: 204 });
  });
  await page.goto("/admin/settings");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    window.dispatchEvent(
      new ErrorEvent("error", { error: new Error("Avery Smith ate 3 cookies"), message: "Avery Smith ate 3 cookies" }),
    );
  });
  await expect.poll(() => sent.length).toBe(1);
  expect(JSON.parse(sent[0])).toEqual({
    app: "pocketclerk",
    event: "client_error",
    route: "/admin/settings",
    error_class: "unhandled",
  });
  expect(sent[0]).not.toContain("Avery");
});

test("keyboard: ? lists the shortcuts, g then a letter navigates, typing in a box is never hijacked", async ({ page }) => {
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");

  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Go to Students")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.keyboard.press("g");
  await page.keyboard.press("u");
  await expect(page).toHaveURL(/\/admin\/students$/);

  // In a text box, g then u is just typing.
  await page.getByLabel("Name", { exact: true }).first().focus();
  await page.keyboard.type("gu?");
  await expect(page).toHaveURL(/\/admin\/students$/);
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeHidden();
});

test("recently deleted: a student taken off shows up with days left, and Restore puts them back", async ({ page }) => {
  await page.goto("/admin/students");
  await page.waitForLoadState("networkidle");
  const row = page.getByRole("row").filter({ hasText: studentName });
  await row.getByRole("button", { name: "Deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();

  await page.goto("/admin/recently-deleted");
  const item = page.getByRole("listitem").filter({ hasText: studentName });
  await expect(item).toContainText("Student, 7 days left");
  await item.getByRole("button", { name: `Restore ${studentName}` }).click();
  await expect(item.getByRole("status")).toHaveText("Restored");

  const sql = database();
  const [s] = await sql<{ active: boolean; deactivated_at: Date | null }[]>`
    SELECT active, deactivated_at FROM students WHERE id = ${studentId}`;
  await sql.end();
  expect(s.active).toBe(true);
  expect(s.deactivated_at).toBeNull();
});

test("drafts: what you type in an add form is kept through a reload, and Start over clears it", async ({ page }) => {
  await page.goto("/admin/teachers");
  await page.waitForLoadState("networkidle");
  const name = page.locator("#new-teacher-name");
  await name.fill(`Draft ${stamp}`);

  await page.reload();
  await expect(page.locator("#new-teacher-name")).toHaveValue(`Draft ${stamp}`);
  await expect(page.getByText("We put back what you were typing.")).toBeVisible();

  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.locator("#new-teacher-name")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("kit.draft.add-teacher"))).toBeNull();
});

test("drafts never keep a PIN", async ({ page }) => {
  await page.goto("/admin/students");
  await page.waitForLoadState("networkidle");
  await page.locator("#new-student-name").fill(`Pin ${stamp}`);
  await page.locator("#new-student-pin").fill("4321");
  await page.locator("#new-student-pin-confirm").fill("4321");
  const draft = await page.evaluate(() => localStorage.getItem("kit.draft.add-student"));
  expect(draft).toBe(JSON.stringify({ name: `Pin ${stamp}` }));
  await page.locator("#new-student-name").fill("");
  expect(await page.evaluate(() => localStorage.getItem("kit.draft.add-student"))).toBeNull();
});

test("autosave: a price edit saves by itself and shows Saved", async ({ page }) => {
  const name = `E2E Autosave ${stamp}`;
  await page.goto("/admin/menu");
  await page.waitForLoadState("networkidle");
  const items = page.locator('[data-tour="menu-items"]');
  await items.getByRole("textbox").first().fill(name);
  await items.getByPlaceholder("1.50").fill("1.00");
  await items.getByRole("button", { name: "Add item" }).click();

  const row = items.getByRole("row").filter({ hasText: name });
  await row.getByRole("button", { name: "Edit" }).click();
  const editing = items.getByRole("row").filter({ has: page.getByRole("button", { name: "Done" }) });
  await editing.getByLabel(/^Price in dollars for/).fill("2.50");
  await expect(editing.getByRole("status")).toHaveText("Saved");

  const sql = database();
  const [saved] = await sql<{ price_cents: number }[]>`SELECT price_cents FROM menu_items WHERE name = ${name}`;
  await sql`DELETE FROM menu_items WHERE name = ${name}`;
  await sql.end();
  expect(saved.price_cents).toBe(250);
});
