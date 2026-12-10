// Admin tab-tap timing on a CPU-throttled phone and on desktop. Needs a production server (pnpm build && pnpm start), DATABASE_URL and SESSION_SECRET. See docs/SPEED.md.
// usage: node measure.mjs <label>   (env BASE, DATABASE_URL, SESSION_SECRET for admin cookie)
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
const require = createRequire(process.cwd() + "/package.json");
const { chromium } = require("playwright");
const postgres = require("postgres");
const BASE = process.env.BASE ?? "http://localhost:3000";
const label = process.argv[2] ?? "run";
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const [{ person_id }] = await sql`SELECT person_id FROM admin_users LIMIT 1`;
await sql.end();
const sig = createHmac("sha256", process.env.SESSION_SECRET).update(person_id).digest("base64url");
const ADMIN = ["/admin", "/admin/students", "/admin/teachers", "/admin/menu", "/admin/inventory", "/admin/orders", "/admin/expenses", "/admin/receipts", "/admin/admins", "/admin/colors"];
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const profiles = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, cpu: 4 },
  desktop: { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1, cpu: 1 },
};
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const out = {};
for (const [pname, p] of Object.entries(profiles)) {
  const ctx = await browser.newContext({ viewport: p.viewport, hasTouch: p.hasTouch, isMobile: p.isMobile, deviceScaleFactor: p.deviceScaleFactor });
  await ctx.addCookies([{ name: "pocketclerk_admin", value: `${person_id}.${sig}`, url: BASE }]);
  await ctx.addInitScript(() => {
    window.__t0 = 0;
    addEventListener("pointerdown", () => { window.__t0 = performance.now(); }, true);
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
  // cold load
  let reqs = 0, bytes = 0; const sizes = {};
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent", () => reqs++);
  cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
  await page.goto(BASE + "/admin", { waitUntil: "load" });
  await page.waitForTimeout(3000);
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; const fcp = performance.getEntriesByName("first-contentful-paint")[0]; return { ttfb: n.responseStart, fcp: fcp?.startTime, load: n.loadEventEnd }; });
  const cold = { requests: reqs, kb: Math.round(bytes / 1024), ...Object.fromEntries(Object.entries(nav).map(([k, v]) => [k, Math.round(v)])) };
  // tap helper
  async function tap(href) {
    if (await page.locator("#admin-menu-button").isVisible()) {
      const open = await page.evaluate(() => document.getElementById("admin-drawer").checked);
      if (!open) { await page.locator("#admin-menu-button").tap(); }
      await page.waitForTimeout(500);
    }
    const target = page.locator(`#admin-nav a[href="${href}"]`).first();
    await target.scrollIntoViewIfNeeded();
    const h = page.evaluate((href) => new Promise((resolve) => {
      let commit = null, fb = null;
      const step = () => {
        const now = performance.now();
        if (window.__t0 && fb === null && document.querySelector(`#admin-nav a[href="${href}"][aria-current]`)) fb = now - window.__t0;
        if (window.__t0 && location.pathname === href && commit === null) commit = now - window.__t0;
        if (window.__t0 && location.pathname === href && !document.querySelector("[data-skeleton]")) return resolve({ commit, fb, ready: now - window.__t0 });
        if (now - (window.__t0 || now) > 8000) return resolve({ commit, fb, ready: 8000 });
        requestAnimationFrame(step);
      };
      window.__t0 = 0; requestAnimationFrame(step);
    }), href);
    await new Promise((r) => setTimeout(r, 50));
    if (p.hasTouch) await target.tap(); else await target.click();
    return h;
  }
  const first = {}; const repeat = {};
  for (const h of ADMIN.slice(1)) first[h] = await tap(h);
  await tap("/admin"); // home
  for (let pass = 0; pass < 4; pass++) for (const h of ADMIN.slice(1)) { const r = await tap(h); (repeat[h] ??= []).push(r); }
  // back navigation: home -> orders -> back
  const backs = [];
  for (let i = 0; i < 5; i++) {
    await tap("/admin"); await tap("/admin/orders");
    await page.evaluate(() => { window.__tb = performance.now(); });
    const t = await page.evaluate(() => new Promise((res) => { const s = performance.now(); history.back(); const f = () => location.pathname === "/admin" ? res(performance.now() - s) : requestAnimationFrame(f); requestAnimationFrame(f); }));
    backs.push(t);
  }
  const rep = Object.values(repeat).flat();
  out[pname] = {
    cold,
    firstTap: { commit_p50: Math.round(med(Object.values(first).map((x) => x.commit ?? x.ready))), ready_p50: Math.round(med(Object.values(first).map((x) => x.ready))), ready_max: Math.round(Math.max(...Object.values(first).map((x) => x.ready))) },
    feedback_first_p50: Math.round(med(Object.values(first).map((x) => x.fb ?? x.ready))),
    feedback_repeat_p50: Math.round(med(rep.map((x) => x.fb ?? x.ready))),
    repeatTap: { commit_p50: Math.round(med(rep.map((x) => x.commit ?? x.ready))), ready_p50: Math.round(med(rep.map((x) => x.ready))), ready_max: Math.round(Math.max(...rep.map((x) => x.ready))) },
    backMs_p50: Math.round(med(backs)),
    perTabRepeatReadyP50: Object.fromEntries(Object.entries(repeat).map(([k, v]) => [k, Math.round(med(v.map((x) => x.ready)))])),
  };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ label, ...out }, null, 1));
