"use server";

import { revalidatePath } from "next/cache";

import { DELETED_KINDS, restoreDeleted, type DeletedKind } from "@/lib/recently-deleted";

import { requireAdmin } from "../require-admin";

export type RestoreResult = { ok: true } | { ok: false; error: "invalid" | "not_found" };

/** Puts one thing back. Server Actions are open endpoints, so the admin check and the input check live here. */
export async function restoreDeletedItem(input: unknown): Promise<RestoreResult> {
  await requireAdmin();

  const b = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const kind = DELETED_KINDS.find((k) => k === b.kind);
  const id = typeof b.id === "string" && /^[0-9a-f-]{36}$/i.test(b.id) ? b.id : null;
  if (!kind || !id) return { ok: false, error: "invalid" };

  const done = await restoreDeleted(kind as DeletedKind, id);
  if (!done) return { ok: false, error: "not_found" };

  // Anything that lists these rows must show the restored one at once. This page is left alone on purpose: the
  // row stays and says "Restored", so the person sees what happened. Any revalidation clears the router cache, so
  // the next visit to this list is fresh anyway.
  for (const path of [
    "/admin",
    "/admin/students",
    "/admin/teachers",
    "/admin/menu",
    "/admin/inventory",
    "/admin/expenses",
  ]) {
    revalidatePath(path);
  }
  return { ok: true };
}
