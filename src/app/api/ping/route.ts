export const dynamic = "force-dynamic";

/**
 * The cart's connection check: no database, no cookies, no body. It answers
 * 204 so a captive portal's 200 login page is not mistaken for our server.
 */
export function GET(): Response {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
