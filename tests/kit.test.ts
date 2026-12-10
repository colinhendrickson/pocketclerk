import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/report/route";
import { db, getClient } from "@/db";
import { students } from "@/db/schema";
import { createAutosave } from "@/lib/kit/autosave";
import { classify, createReporter, routeTemplate, setKnownRoutes } from "@/lib/kit/report";
import { ROUTE_TEMPLATES } from "@/lib/kit/routes";
import { createSettingsStore, FIRST_PAINT_SCRIPT, SETTINGS_KEY } from "@/lib/kit/settings";
import { daysLeft, expired, KEEP_DAYS } from "@/lib/kit/trash";
import { activeState, listRecentlyDeleted, restoreDeleted, windowStart } from "@/lib/recently-deleted";
import { eq } from "drizzle-orm";

/**
 * The shared app kit as PocketClerk uses it: the same names and storage keys as app-template's `src/kit`
 * (docs/standards/README.md). Logic only; the screens are in tests/e2e/kit.spec.ts.
 */

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("settings store", () => {
  it("defaults to reports on and the device's text size", () => {
    expect(createSettingsStore(memory()).get()).toEqual({ reports: true, textScale: 0 });
  });

  it("uses the kit's storage key and keeps other kit fields it does not know", () => {
    const store = memory({ [SETTINGS_KEY]: JSON.stringify({ motion: "bold", textScale: 1.2 }) });
    const s = createSettingsStore(store);
    expect(s.get().textScale).toBe(1.2);
    s.set({ reports: false });
    expect(JSON.parse(store.data.get(SETTINGS_KEY) ?? "{}")).toMatchObject({
      motion: "bold",
      textScale: 1.2,
      reports: false,
    });
  });

  it("falls back to the defaults on a corrupt or out-of-range value", () => {
    expect(createSettingsStore(memory({ [SETTINGS_KEY]: "{nope" })).get().textScale).toBe(0);
    expect(createSettingsStore(memory({ [SETTINGS_KEY]: JSON.stringify({ textScale: 9 }) })).get().textScale).toBe(0);
    expect(createSettingsStore(memory({ [SETTINGS_KEY]: JSON.stringify({ reports: "yes" }) })).get().reports).toBe(true);
  });

  it("notifies subscribers", () => {
    const s = createSettingsStore(memory());
    const listener = vi.fn();
    const off = s.subscribe(listener);
    s.set({ textScale: 1.1 });
    off();
    s.set({ textScale: 1.2 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("the first-paint script is plain and guarded", () => {
    expect(FIRST_PAINT_SCRIPT).toContain("try{");
    expect(FIRST_PAINT_SCRIPT).toContain("catch(e){}");
    expect(FIRST_PAINT_SCRIPT).toContain(SETTINGS_KEY);
  });
});

describe("anonymous error reports", () => {
  beforeEach(() => setKnownRoutes(ROUTE_TEMPLATES));

  it("maps a real path to its template so a student id never leaves the browser", () => {
    expect(routeTemplate("/pin/3f2b8c1e-7a4d-4e0b-9d6a-1c2b3d4e5f60")).toBe("/pin/:id");
    expect(routeTemplate("/admin/students?x=1#top")).toBe("/admin/students");
    expect(routeTemplate("/admin/students/some-secret")).toBe("other");
  });

  it("classifies by type and wording and never keeps the wording", () => {
    expect(classify(new TypeError("Failed to fetch"))).toBe("network");
    expect(classify({ name: "TimeoutError" })).toBe("timeout");
    expect(classify(new Error("Avery cannot sign in"), "render")).toBe("render");
  });

  it("sends only the four declared fields, once per route and class, and not when switched off", () => {
    const send = vi.fn();
    let on = true;
    const r = createReporter({ app: "pocketclerk", endpoint: "/api/report", enabled: () => on, send });
    r.report("render", "/pin/3f2b8c1e-7a4d-4e0b-9d6a-1c2b3d4e5f60");
    r.report("render", "/pin/aaaaaaaa-7a4d-4e0b-9d6a-1c2b3d4e5f60");
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0][1] as string)).toEqual({
      app: "pocketclerk",
      event: "client_error",
      route: "/pin/:id",
      error_class: "render",
    });
    on = false;
    r.report("network", "/admin");
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/report", () => {
  const post = (body: unknown) =>
    POST(new Request("http://x/api/report", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  const good = { app: "pocketclerk", event: "client_error", route: "/admin/menu", error_class: "render" };

  it("logs exactly the declared fields and answers 204", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect((await post(good)).status).toBe(204);
    expect(info).toHaveBeenCalledTimes(1);
    expect(JSON.parse(info.mock.calls[0][0] as string)).toEqual(good);
    info.mockRestore();
  });

  it.each([
    ["extra field", { ...good, message: "Avery Smith" }],
    ["route not in the list", { ...good, route: "/admin/students/42" }],
    ["unknown class", { ...good, error_class: "boom" }],
    ["wrong app", { ...good, app: "other" }],
    ["not json", "{"],
    ["too long", "x".repeat(600)],
  ])("drops %s without logging, and still answers 204", async (_name, body) => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect((await post(body)).status).toBe(204);
    expect(info).not.toHaveBeenCalled();
    info.mockRestore();
  });
});

describe("autosave", () => {
  it("keeps a local draft until the server confirms, and holds it while offline", async () => {
    const store = memory();
    let online = false;
    const save = vi.fn(async () => {});
    const a = createAutosave<{ n: number }>({ key: "t", save, storage: store, online: () => online, delayMs: 0 });
    a.change({ n: 1 });
    expect(store.data.get("kit.draft.t")).toBe('{"n":1}');
    await a.flush();
    expect(a.status()).toBe("offline");
    expect(save).not.toHaveBeenCalled();
    online = true;
    await a.flush();
    expect(save).toHaveBeenCalledWith({ n: 1 });
    expect(a.status()).toBe("saved");
    expect(store.data.has("kit.draft.t")).toBe(false);
  });

  it("keeps the draft when the server refuses", async () => {
    const store = memory();
    const a = createAutosave<number>({
      key: "t",
      save: async () => {
        throw new Error("no");
      },
      storage: store,
      online: () => true,
    });
    a.change(5);
    await a.flush();
    expect(a.status()).toBe("failed");
    expect(store.data.get("kit.draft.t")).toBe("5");
  });
});

describe("Recently Deleted window", () => {
  const day = 86_400_000;
  it("is 7 days", () => {
    expect(KEEP_DAYS).toBe(7);
    const now = Date.UTC(2026, 11, 10);
    expect(daysLeft(now - 1000, now)).toBe(7);
    expect(daysLeft(now - 3 * day, now)).toBe(4);
    expect(expired(now - 7 * day, now)).toBe(true);
    expect(windowStart(new Date(now)).getTime()).toBe(now - 7 * day);
  });

  it("stamps the moment of taking off and clears it on restore", () => {
    expect(activeState(true)).toEqual({ active: true, deactivatedAt: null });
    const off = activeState(false);
    expect(off.active).toBe(false);
    expect(off.deactivatedAt).toBeInstanceOf(Date);
  });
});

describe("Recently Deleted (database)", () => {
  const name = `Kit test ${Date.now()}`;
  const ids: string[] = [];
  afterAll(async () => {
    for (const id of ids) await db.delete(students).where(eq(students.id, id));
    await getClient().end();
  });

  async function addStudent(opts: { deactivatedDaysAgo?: number }) {
    const when = opts.deactivatedDaysAgo === undefined ? null : new Date(Date.now() - opts.deactivatedDaysAgo * 86_400_000);
    const [row] = await db
      .insert(students)
      .values({ displayName: `${name} ${ids.length}`, pinHash: "unused", active: when === null, deactivatedAt: when })
      .returning({ id: students.id });
    ids.push(row.id);
    return row.id;
  }

  it("lists what was taken off in the last 7 days, not older, not active, and not unstamped", async () => {
    const recent = await addStudent({ deactivatedDaysAgo: 2 });
    const old = await addStudent({ deactivatedDaysAgo: 9 });
    const active = await addStudent({});
    const [unstamped] = await db
      .insert(students)
      .values({ displayName: `${name} unstamped`, pinHash: "unused", active: false })
      .returning({ id: students.id });
    ids.push(unstamped.id);

    const rows = await listRecentlyDeleted();
    const found = new Set(rows.map((r) => r.id));
    expect(found.has(recent)).toBe(true);
    expect(found.has(old)).toBe(false);
    expect(found.has(active)).toBe(false);
    expect(found.has(unstamped.id)).toBe(false);
    expect(rows.find((r) => r.id === recent)?.kind).toBe("student");
  });

  it("restores an item, clears the stamp, and reports not found the second time", async () => {
    const id = await addStudent({ deactivatedDaysAgo: 1 });
    expect(await restoreDeleted("student", id)).toBe(true);
    const [row] = await db.select().from(students).where(eq(students.id, id));
    expect(row.active).toBe(true);
    expect(row.deactivatedAt).toBeNull();
    expect(await restoreDeleted("student", "00000000-0000-0000-0000-000000000000")).toBe(false);
  });
});
