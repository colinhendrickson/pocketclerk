import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deliverQueuedEmails } from "@/lib/deliver-receipts";
import { placeOrder } from "@/lib/orders";
import { getActiveShift } from "@/lib/queries";
import { getCrewSession, getShiftSession } from "@/lib/session";
import { isUuid, parseCompleteOrder } from "@/lib/validate";

export type CompleteOrderResult =
  | {
      ok: true;
      orderId: string;
      totalCents: number;
      paymentMethod: "cash" | "card";
      changeCents: number | null;
    }
  | {
      ok: false;
      error: "no_shift" | "invalid" | "insufficient" | "unknown_item" | "card_disabled";
    };

/**
 * Records a sale for the paired iPad making the request. Pricing, idempotency
 * and receipt jobs live in src/lib/orders.ts; a retried order id returns the
 * recorded result.
 *
 * `claimedShiftId` is the shift the sale was rung up under. A sale queued on the
 * iPad while offline carries it, so that sending it later, after someone else
 * has taken the register, still credits the right student. It is honoured only
 * for a shift that is open and on this iPad's crew; anything else is refused,
 * so a request cannot name a shift the iPad is not working. Without one, the
 * register's current shift is used.
 */
export async function completeOrderForDevice(
  input: unknown,
  claimedShiftId?: unknown,
): Promise<CompleteOrderResult> {
  const sessionShiftId = await getShiftSession();
  let shiftId = sessionShiftId;
  if (claimedShiftId !== undefined) {
    if (!isUuid(claimedShiftId)) return { ok: false, error: "invalid" };
    const onThisIpad =
      claimedShiftId === sessionShiftId || (await getCrewSession()).includes(claimedShiftId);
    shiftId = onThisIpad ? claimedShiftId : null;
  }
  if (!shiftId) return { ok: false, error: "no_shift" };

  const shift = await getActiveShift(shiftId);
  if (!shift) return { ok: false, error: "no_shift" };

  const parsed = parseCompleteOrder(input);
  if (!parsed) return { ok: false, error: "invalid" };

  const result = await placeOrder(shift.id, parsed);
  if (!result.ok) return result;
  const { orderId, totalCents, paymentMethod, changeCents } = result;
  if (!result.created) return { ok: true, orderId, totalCents, paymentMethod, changeCents };

  // Send email receipts after the response so a slow provider never delays the
  // cart. Failures leave jobs queued for the daily cron sweep, which on the free
  // Vercel plan is otherwise the only delivery path.
  after(async () => {
    try {
      await deliverQueuedEmails();
    } catch (error) {
      // Per-job failures are recorded on the job row; this logs failures that
      // happen before any job is claimed.
      console.error(
        `[receipts] post-order delivery failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });

  revalidatePath("/shift");
  return { ok: true, orderId, totalCents, paymentMethod, changeCents };
}
