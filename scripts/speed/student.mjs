// Student dashboard tap timing on phone, iPad and desktop. Needs a production server and a seeded database. See docs/SPEED.md.
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/package.json");
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3000";
const label = process.argv[2] ?? "run";
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const profiles = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, dsf: 2, cpu: 4 },
  ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: false, dsf: 2, cpu: 4 },
  desktop: { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false, dsf: 1, cpu: 1 },
};
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const out = {};
for (const [pname, p] of Object.entries(profiles)) {
  const ctx = await browser.newContext({ viewport: p.viewport, hasTouch: p.hasTouch, isMobile: p.isMobile, deviceScaleFactor: p.dsf });
  await ctx.addInitScript(() => { window.__t0 = 0; addEventListener("pointerdown", () => { window.__t0 = performance.now(); }, true); });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
  let reqs = 0, bytes = 0;
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent", () => reqs++);
  cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
  await page.goto(BASE + "/cart", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; const f = performance.getEntriesByName("first-contentful-paint")[0]; return { ttfb: Math.round(n.responseStart), fcp: Math.round(f?.startTime ?? 0), load: Math.round(n.loadEventEnd) }; });
  const cold = { requests: reqs, kb: Math.round(bytes / 1024), ...nav };
  const tapTo = async (locator, path) => {
    const h = page.evaluate((path) => new Promise((resolve) => {
      let fb = null;
      const step = () => {
        const now = performance.now();
        if (window.__t0 && fb === null && document.querySelector("button[aria-busy]")) { fb = now - window.__t0; window.__fb = fb; }
        if (window.__t0 && location.pathname === path && !document.querySelector("[data-skeleton]")) return resolve(now - window.__t0);
        if (window.__t0 && now - window.__t0 > 8000) return resolve(8000);
        requestAnimationFrame(step);
      };
      window.__t0 = 0; requestAnimationFrame(step);
    }), path);
    await new Promise((r) => setTimeout(r, 50));
    if (p.hasTouch) await locator.tap(); else await locator.click();
    return h;
  };
  const t0 = Date.now();
  const signin = await tapTo(page.locator('a[href^="/pin/"]').first(), (await page.locator('a[href^="/pin/"]').first().getAttribute("href")));
  const sinStart = Date.now();
  for (const d of ["1", "2", "3"]) { const b = page.getByRole("button", { name: d, exact: true }); if (p.hasTouch) await b.tap(); else await b.click(); }
  const pinHtap = await tapTo(page.getByRole("button", { name: "4", exact: true }), "/shift");
  const dests = [["Start classroom order", "/shift/order"], ["Today", "/shift/orders"], ["Inventory", "/shift/inventory"]];
  const first = {}, repeat = {}, backs = {}, fbs = {};
  for (const [name, path] of dests) {
    for (let i = 0; i < 5; i++) {
      const btn = page.getByRole("button", { name: new RegExp(name, "i") }).first();
      const t = await tapTo(btn, path); (fbs[path] ??= []).push(await page.evaluate(() => { const v = window.__fb; window.__fb = undefined; return v ?? null; }));
      if (i === 0) first[path] = t; else (repeat[path] ??= []).push(t);
      const b = await page.evaluate(() => new Promise((res) => { const s = performance.now(); history.back(); const f = () => location.pathname === "/shift" ? res(performance.now() - s) : requestAnimationFrame(f); requestAnimationFrame(f); }));
      (backs[path] ??= []).push(b);
      await page.waitForTimeout(200);
    }
  }
  const rep = Object.values(repeat).flat();
  out[pname] = { cold, signIn_pinLink_ms: Math.round(signin), pinSubmit_ms: Math.round(pinHtap), firstTapMs: Object.fromEntries(Object.entries(first).map(([k, v]) => [k, Math.round(v)])), repeatTap_p50: Math.round(med(rep)), repeatTap_max: Math.round(Math.max(...rep)), perDest_p50: Object.fromEntries(Object.entries(repeat).map(([k, v]) => [k, Math.round(med(v))])), feedback_p50: Math.round(med(Object.values(fbs).flat().filter((x) => x !== null))), back_p50: Math.round(med(Object.values(backs).flat())) };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ label, ...out }, null, 1));
