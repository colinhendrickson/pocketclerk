import { NextResponse } from "next/server";

import { completeOrderForDevice } from "@/lib/complete-order";
import { isPaired } from "@/lib/device";
import { isUuid } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** An order is at most 20 lines of ids and numbers; anything bigger is not ours. */
const MAX_BODY_BYTES = 16 * 1024;

const noStore = { "Cache-Control": "no-store" };

/**
 * Records a sale from the cart. A route rather than a server action on
 * purpose: Next.js runs a page's server actions one at a time, so one hung
 * action on a bad connection would freeze every later tap, and an action
 * cannot be cancelled. A plain fetch can be given a deadline and aborted, and
 * carries the order id as an `Idempotency-Key` so a retry after a lost response
 * returns the recorded sale instead of counting it twice.
 *
 * Browsers will not send a JSON body with this header cross-site without
 * asking first, and the Sec-Fetch-Site check refuses it outright, so the
 * device cookie alone cannot be used to post a sale from another site.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 403, headers: noStore });
  }
  if (!(await isPaired())) {
    return NextResponse.json({ ok: false, error: "not_paired" }, { status: 403, headers: noStore });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 415, headers: noStore });
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 413, headers: noStore });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400, headers: noStore });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400, headers: noStore });
  }

  // The key and the body's order id must agree, so a stray retry of one sale
  // can never be recorded as another.
  const key = request.headers.get("idempotency-key");
  const { shiftId, ...order } = body as Record<string, unknown>;
  if (!isUuid(key) || (order as { orderId?: unknown }).orderId !== key) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400, headers: noStore });
  }

  const result = await completeOrderForDevice(order, shiftId);
  // A refused sale is a clear answer, not a transport failure: 200 keeps the
  // cart from retrying it, and the `ok` flag carries the reason.
  return NextResponse.json(result, { headers: noStore });
}
