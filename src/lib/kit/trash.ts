/**
 * Copied from app-template src/kit/trash.ts (kit commit 4d466a8). Keep it in step with the kit: change it there first.
 */
export const KEEP_DAYS = 7

const DAY = 86_400_000

/** Whole days an item deleted at `deletedAt` (epoch ms) still has in Recently Deleted. */
export function daysLeft(deletedAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + KEEP_DAYS * DAY - now) / DAY))
}

export function expired(deletedAt: number, now: number = Date.now()): boolean {
  return now - deletedAt >= KEEP_DAYS * DAY
}
