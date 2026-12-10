/**
 * Every route template in the app. A real path is mapped to one of these before anything is sent, so a student's
 * id in `/pin/<id>` can never leave the browser, and the server accepts only these (or "other") back.
 */
export const ROUTE_TEMPLATES = [
  "/",
  "/cart",
  "/shift",
  "/pin/:id",
  "/not-set-up",
  "/admin",
  "/admin/sign-in",
  "/admin/students",
  "/admin/teachers",
  "/admin/menu",
  "/admin/inventory",
  "/admin/orders",
  "/admin/expenses",
  "/admin/receipts",
  "/admin/admins",
  "/admin/colors",
  "/admin/settings",
  "/admin/recently-deleted",
  "/admin/verify",
];
