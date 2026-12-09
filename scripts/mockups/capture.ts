/**
 * Regenerates the PocketClerk mockup canvas from the live app.
 *
 *   pnpm mockups            (dev server on :3000, seeded database; see docs/MOCKUPS.md)
 *
 * Every frame is the real rendered page, serialized to static markup with its
 * computed styles inline (scripts/mockups/serialize.js), so the canvas always
 * matches what is live and each element stays editable. Writes a Design canvas
 * folder (`project/canvas.json` + one `.dc.html` per frame) to $OUT
 * (default .mockups/). Publishing it to the artifact is a separate step.
 *
 * Add a screen = add a `frame(...)` call below, in the same change as the UI.
 */
import { createHmac } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";

import "../../src/db/load-env";

const BASE = process.env.MOCKUP_BASE_URL ?? "http://localhost:3000";
const OUT = process.env.OUT ?? ".mockups";
const SERIALIZE = readFileSync(join(import.meta.dirname, "serialize.js"), "utf8");

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

interface Frame {
  file: string;
  title: string;
  group: string;
  w: number;
  h: number;
  html: string;
}
const frames: Frame[] = [];

async function newContext(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  opts: { w: number; h: number; ua?: string; mobile?: boolean; admin?: boolean; installed?: boolean },
) {
  const ctx = await browser.newContext({
    viewport: { width: opts.w, height: opts.h },
    userAgent: opts.ua,
    isMobile: opts.mobile,
    hasTouch: opts.mobile,
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  if (opts.admin) await signInAsAdmin(ctx);
  const page = await ctx.newPage();
  if (opts.installed) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] });
  }
  return { ctx, page };
}

async function signInAsAdmin(ctx: BrowserContext) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET must be set.");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [admin] = await sql<{ person_id: string }[]>`SELECT person_id FROM admin_users LIMIT 1`;
  await sql.end();
  const signature = createHmac("sha256", secret).update(admin.person_id).digest("base64url");
  await ctx.addCookies([{ name: "pocketclerk_admin", value: `${admin.person_id}.${signature}`, url: BASE }]);
}

async function snap(page: Page, file: string, title: string, group: string, fullPage = false) {
  await page.waitForTimeout(900);
  const vp = page.viewportSize()!;
  const h = fullPage
    ? Math.max(vp.height, await page.evaluate(() => document.documentElement.scrollHeight))
    : vp.height;
  const html = (await page.evaluate(`(${SERIALIZE})(${JSON.stringify({ width: vp.width, height: h })})`)) as string;
  frames.push({ file, title, group, w: vp.width, h, html });
  console.log("captured", file, `${vp.width}x${h}`, `${Math.round(html.length / 1024)}kB`);
}

const page_ = (title: string, body: string, w: number, h: number) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap">
<style>
/* Tailwind preflight, so the static markup starts from the same baseline as the live app. */
*,::before,::after{box-sizing:border-box;margin:0;padding:0;border:0 solid}
h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}
a{color:inherit;text-decoration:inherit}
ol,ul,menu{list-style:none}
button,input,select,textarea{font:inherit;letter-spacing:inherit;color:inherit;border-radius:0;background-color:transparent}
table{border-collapse:collapse}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`;

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

  // ---- Student cart: one shift, in order (iPad landscape) -------------------
  {
    const { ctx, page } = await newContext(browser, { w: 1180, h: 820 });
    const S = "Student cart";
    await page.goto(`${BASE}/cart`);
    await snap(page, "Main.dc.html", "Student: tap your name", S);
    await page.locator('a[href^="/pin/"]').first().click();
    await page.waitForURL(/\/pin\//);
    await snap(page, "Student-pin.dc.html", "Student: enter your PIN", S);
    for (const d of ["1", "2", "3", "4"]) await page.getByRole("button", { name: d, exact: true }).click();
    await page.waitForURL(/\/shift$/, { timeout: 20_000 });
    await snap(page, "Student-shift-home.dc.html", "Student: shift home", S);
    await page.getByRole("button", { name: /Start classroom order/i }).click();
    await page.waitForURL(/\/shift\/order$/);
    await snap(page, "Student-order-teacher.dc.html", "Order step 1: pick the teacher", S, true);
    await page.locator("button:has(.card-body)").first().click();
    await snap(page, "Student-order-build.dc.html", "Order step 2: build the order", S, true);
    await page.getByRole("button", { name: /Add one Coffee$/i }).first().click();
    await snap(page, "Student-order-addons.dc.html", "Order step 2: add-ons", S, true);
    await page.getByRole("button", { name: "Add one Sugar", exact: true }).click();
    await page.getByRole("button", { name: "Add another item" }).click();
    await page.getByRole("button", { name: /Add one Tea$/i }).first().click().catch(() => {});
    await page.getByRole("button", { name: /Go to payment/i }).click();
    await snap(page, "Student-order-pay.dc.html", "Order step 3: payment", S, true);
    await page.getByRole("button", { name: /^\$5/ }).click();
    await snap(page, "Student-order-change.dc.html", "Order step 3: make change", S, true);
    await page.getByRole("button", { name: /Change given/i }).click();
    await page.getByRole("heading", { name: /Change given/ }).waitFor({ timeout: 20_000 });
    await snap(page, "Student-order-receipt.dc.html", "Order step 4: receipt", S, true);
    await page.getByRole("button", { name: /Back to your shift/i }).click();
    await page.waitForURL(/\/shift$/);
    await page.getByRole("button", { name: /Today.s orders/i }).click();
    await page.waitForURL(/\/shift\/orders$/);
    await snap(page, "Student-orders.dc.html", "Student: today's orders", S, true);
    await page.goto(`${BASE}/shift/inventory`);
    await snap(page, "Student-inventory.dc.html", "Student: count the inventory", S, true);
    const rows = page.locator('li:has(button[aria-label^="One fewer"])');
    for (let i = 0; i < (await rows.count()); i++) await rows.nth(i).locator('button[aria-label^="One fewer"]').click();
    for (;;) {
      const n = await page.getByRole("button", { name: /Mark restocked/i }).count();
      if (!n) break;
      await page.getByRole("button", { name: /Mark restocked/i }).first().click();
    }
    await page.getByRole("button", { name: /Done, go to clock out/i }).click();
    await page.waitForURL(/\/clock-out$/);
    await snap(page, "Student-clock-out.dc.html", "Student: clock-out checklist", S, true);
    const boxes = page.getByRole("checkbox");
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).click();
    await page.getByRole("button", { name: /^Clock out$/ }).click();
    await page.getByRole("heading", { name: /Nice work,/ }).waitFor({ timeout: 20_000 });
    await snap(page, "Student-shift-summary.dc.html", "Student: shift summary", S, true);
    await ctx.close();
  }

  // ---- Admin ----------------------------------------------------------------
  const A = "Admin: signed in";
  {
    const { ctx, page } = await newContext(browser, { w: 1280, h: 800, ua: UA.desktop, admin: true, installed: true });
    await page.goto(`${BASE}/admin`);
    await snap(page, "Admin-home.dc.html", "Admin home (installed app)", A, true);
    for (const [path, name, title] of [
      ["students", "Admin-students", "Students"],
      ["teachers", "Admin-teachers", "Teachers"],
      ["menu", "Admin-menu", "Menu"],
      ["inventory", "Admin-inventory", "Inventory"],
      ["orders", "Admin-orders", "Orders"],
      ["expenses", "Admin-expenses", "Expenses"],
      ["receipts", "Admin-receipts", "Receipts"],
      ["admins", "Admin-admins", "Admins"],
      ["colors", "Admin-colors", "Colors"],
    ] as const) {
      await page.goto(`${BASE}/admin/${path}`);
      await snap(page, `${name}.dc.html`, `Admin: ${title}`, A, true);
    }
    await ctx.close();
  }
  const I = "Admin: sign-in and the install request";
  {
    const { ctx, page } = await newContext(browser, { w: 1280, h: 800, ua: UA.desktop, installed: true });
    await page.goto(`${BASE}/admin/sign-in`);
    await snap(page, "Admin-sign-in.dc.html", "Admin sign-in (installed app)", I);
    await page.goto(`${BASE}/admin/sign-in?sent=1&email=staff%40example.edu`);
    await snap(page, "Admin-sign-in-code.dc.html", "Admin sign-in: enter the code", I);
    await ctx.close();
  }
  {
    const { ctx, page } = await newContext(browser, { w: 1280, h: 800, ua: UA.desktop });
    await page.goto(`${BASE}/admin/sign-in`);
    await page.getByTestId("install-gate").waitFor();
    await snap(page, "Admin-install-desktop.dc.html", "Install request (desktop browser tab)", I);
    await ctx.close();
  }
  {
    const { ctx, page } = await newContext(browser, { w: 390, h: 844, ua: UA.iphone, mobile: true });
    await page.goto(`${BASE}/admin/sign-in`);
    await page.getByTestId("install-gate").waitFor();
    await snap(page, "Admin-install-iphone.dc.html", "Install request (iPhone Safari)", I);
    await ctx.close();
  }
  {
    const { ctx, page } = await newContext(browser, { w: 390, h: 844, ua: UA.android, mobile: true });
    await page.goto(`${BASE}/admin/sign-in`);
    await page.getByTestId("install-gate").waitFor();
    // A string, not a function: tsx rewrites function bodies with helpers the page does not have.
    await page.evaluate(`(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(e, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: "dismissed" }) });
      window.dispatchEvent(e);
    })()`);
    await page.getByRole("button", { name: "Install PocketClerk" }).waitFor();
    await snap(page, "Admin-install-android.dc.html", "Install request (Android Chrome, Install button)", I);
    await ctx.close();
  }
  {
    const { ctx, page } = await newContext(browser, { w: 1280, h: 800, ua: UA.desktop, admin: true });
    await page.goto(`${BASE}/admin`);
    await page.getByTestId("install-onboarding").waitFor();
    await snap(page, "Admin-home-install-card.dc.html", "Admin home (browser tab shows the install card)", I, true);
    await ctx.close();
  }

  await browser.close();

  // ---- Write the canvas -------------------------------------------------------
  mkdirSync(join(OUT, "project"), { recursive: true });
  const boards: Record<string, unknown> = {};
  const notes: Record<string, unknown> = {};
  const order: string[] = [];
  const MAX_ROW = 3900;
  let y = 0;
  let gi = 0;
  for (const group of [...new Set(frames.map((f) => f.group))]) {
    const list = frames.filter((f) => f.group === group);
    notes[`t${gi++}`] = { x: 0, y: y + 0, text: group, kind: "title1", maxW: MAX_ROW };
    y += 330;
    let x = 0;
    let rowH = 0;
    for (const f of list) {
      if (x > 0 && x + f.w > MAX_ROW) {
        x = 0;
        y += rowH + 120;
        rowH = 0;
      }
      writeFileSync(join(OUT, "project", f.file), page_(f.title, f.html, f.w, f.h));
      boards[f.file] = { x, y, w: f.w, h: f.h, title: f.title };
      order.push(f.file);
      x += f.w + 80;
      rowH = Math.max(rowH, f.h);
    }
    y += rowH + 200;
  }
  const index = {
    v: 3,
    createdOnFiles: { v: 1, at: new Date().toISOString() },
    title: "PocketClerk: every screen",
    launch: { view: "canvas" },
    pages: [],
    boards,
    order,
    notes,
    designSystems: [],
  };
  writeFileSync(join(OUT, "project", "canvas.json"), JSON.stringify(index, null, 1));
  console.log(`wrote ${frames.length} frames to ${OUT}/project`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
