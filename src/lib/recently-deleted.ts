import { and, eq, gt, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { addons, expenses, inventoryItems, menuItems, persons, students, teacherProfiles } from "@/db/schema";
import { formatUSD } from "@/lib/money";

import { KEEP_DAYS } from "./kit/trash";

/**
 * Recently Deleted (kit standard: 7 days, restorable). PocketClerk never hard-deletes school data, so "deleted"
 * means taken off (`active = false`). This stamps the moment it happened so the list can show what was taken off in the
 * last 7 days. After 7 days an item leaves the list but is still kept, with its hours, orders and receipts, and an
 * admin can still bring it back from its own page.
 */
export function activeState(active: boolean): { active: boolean; deactivatedAt: Date | null } {
  return { active, deactivatedAt: active ? null : new Date() };
}

export const DELETED_KINDS = [
  "student",
  "teacher",
  "menu_item",
  "addon",
  "supply",
  "expense",
] as const;
export type DeletedKind = (typeof DELETED_KINDS)[number];

export interface DeletedRow {
  kind: DeletedKind;
  id: string;
  label: string;
  /** The words for what it was ("Student", "Menu item"). */
  kindLabel: string;
  deletedAt: Date;
}

export const KIND_LABEL: Record<DeletedKind, string> = {
  student: "Student",
  teacher: "Teacher",
  menu_item: "Menu item",
  addon: "Add-on",
  supply: "Supply",
  expense: "Expense",
};

const DAY_MS = 86_400_000;

/** The start of the window, injectable for tests. */
export function windowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - KEEP_DAYS * DAY_MS);
}

/** Everything taken off in the last 7 days across the six lists, newest first. */
export async function listRecentlyDeleted(now: Date = new Date()): Promise<DeletedRow[]> {
  const since = windowStart(now);

  const [s, t, mi, ad, inv, ex] = await Promise.all([
    db
      .select({ id: students.id, name: students.displayName, at: students.deactivatedAt })
      .from(students)
      .where(and(eq(students.active, false), isNotNull(students.deactivatedAt), gt(students.deactivatedAt, since))),
    db
      .select({ id: teacherProfiles.personId, name: persons.name, at: teacherProfiles.deactivatedAt })
      .from(teacherProfiles)
      .innerJoin(persons, eq(persons.id, teacherProfiles.personId))
      .where(
        and(
          eq(teacherProfiles.active, false),
          isNotNull(teacherProfiles.deactivatedAt),
          gt(teacherProfiles.deactivatedAt, since),
        ),
      ),
    db
      .select({ id: menuItems.id, name: menuItems.name, at: menuItems.deactivatedAt })
      .from(menuItems)
      .where(and(eq(menuItems.active, false), isNotNull(menuItems.deactivatedAt), gt(menuItems.deactivatedAt, since))),
    db
      .select({ id: addons.id, name: addons.name, at: addons.deactivatedAt })
      .from(addons)
      .where(and(eq(addons.active, false), isNotNull(addons.deactivatedAt), gt(addons.deactivatedAt, since))),
    db
      .select({ id: inventoryItems.id, name: inventoryItems.name, at: inventoryItems.deactivatedAt })
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.active, false),
          isNotNull(inventoryItems.deactivatedAt),
          gt(inventoryItems.deactivatedAt, since),
        ),
      ),
    db
      .select({
        id: expenses.id,
        name: expenses.description,
        cents: expenses.amountCents,
        at: expenses.deactivatedAt,
      })
      .from(expenses)
      .where(and(eq(expenses.active, false), isNotNull(expenses.deactivatedAt), gt(expenses.deactivatedAt, since))),
  ]);

  const rows: DeletedRow[] = [
    ...s.map((r) => ({ kind: "student" as const, id: r.id, label: r.name, at: r.at })),
    ...t.map((r) => ({ kind: "teacher" as const, id: r.id, label: r.name, at: r.at })),
    ...mi.map((r) => ({ kind: "menu_item" as const, id: r.id, label: r.name, at: r.at })),
    ...ad.map((r) => ({ kind: "addon" as const, id: r.id, label: r.name, at: r.at })),
    ...inv.map((r) => ({ kind: "supply" as const, id: r.id, label: r.name, at: r.at })),
    ...ex.map((r) => ({
      kind: "expense" as const,
      id: r.id,
      label: `${r.name} (${formatUSD(r.cents)})`,
      at: r.at,
    })),
  ]
    .filter((r): r is typeof r & { at: Date } => r.at instanceof Date)
    .map((r) => ({ kind: r.kind, id: r.id, label: r.label, kindLabel: KIND_LABEL[r.kind], deletedAt: r.at }));

  return rows.sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());
}

/** Puts one item back. Returns false when nothing matched (already restored, or the id is wrong). */
export async function restoreDeleted(kind: DeletedKind, id: string): Promise<boolean> {
  const back = activeState(true);
  const hit = async (rows: { id: string }[]) => rows.length > 0;
  switch (kind) {
    case "student":
      return hit(await db.update(students).set(back).where(eq(students.id, id)).returning({ id: students.id }));
    case "teacher":
      return hit(
        await db.update(teacherProfiles).set(back).where(eq(teacherProfiles.personId, id)).returning({ id: teacherProfiles.personId }),
      );
    case "menu_item":
      return hit(await db.update(menuItems).set(back).where(eq(menuItems.id, id)).returning({ id: menuItems.id }));
    case "addon":
      return hit(await db.update(addons).set(back).where(eq(addons.id, id)).returning({ id: addons.id }));
    case "supply":
      return hit(
        await db.update(inventoryItems).set(back).where(eq(inventoryItems.id, id)).returning({ id: inventoryItems.id }),
      );
    case "expense":
      return hit(await db.update(expenses).set(back).where(eq(expenses.id, id)).returning({ id: expenses.id }));
  }
}
