import { NextResponse } from "next/server";

import { errorClasses } from "@/lib/kit/report";
import { ROUTE_TEMPLATES } from "@/lib/kit/routes";

export const dynamic = "force-dynamic";

/**
 * Anonymous client error reports (homelab ADR 0015, `telemetry.yaml`). Accepts exactly the declared fields and
 * nothing else: the event name, a route template from a fixed list and an error class from a fixed list. The
 * body is never stored. One structured log line is written, which is the aggregate count; the request's address
 * and headers are not logged. Anything that does not match is dropped with a 204, so a probe learns nothing.
 *
 * Students cannot be named here: there is no free text, no id, no message and no stack.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const done = new NextResponse(null, { status: 204 });
  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > 512) return done;

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return done;
  }
  if (!body || typeof body !== "object") return done;
  const b = body as Record<string, unknown>;

  const route = typeof b.route === "string" ? b.route : "";
  const errorClass = typeof b.error_class === "string" ? b.error_class : "";
  const valid =
    b.app === "pocketclerk" &&
    b.event === "client_error" &&
    (ROUTE_TEMPLATES.includes(route) || route === "other") &&
    (errorClasses as readonly string[]).includes(errorClass) &&
    Object.keys(b).length === 4;
  if (!valid) return done;

  console.info(
    JSON.stringify({ app: "pocketclerk", event: "client_error", route, error_class: errorClass }),
  );
  return done;
}
