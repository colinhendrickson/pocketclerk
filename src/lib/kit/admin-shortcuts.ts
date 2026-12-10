/**
 * The admin side's keyboard shortcuts (kit standard: the full desktop set, and ? lists them). Two-key chords in the
 * kit's style: press g, then a letter. One list feeds the registration, the ? dialog and the Settings page, so
 * they cannot drift. `g h` and `g s` are the kit's own (home and Settings).
 */
export interface AdminShortcut {
  keys: string;
  label: string;
  href: string;
}

export const ADMIN_SHORTCUTS: AdminShortcut[] = [
  { keys: "g h", label: "Go to Dashboard", href: "/admin" },
  { keys: "g u", label: "Go to Students", href: "/admin/students" },
  { keys: "g t", label: "Go to Teachers", href: "/admin/teachers" },
  { keys: "g m", label: "Go to Menu", href: "/admin/menu" },
  { keys: "g i", label: "Go to Inventory", href: "/admin/inventory" },
  { keys: "g o", label: "Go to Orders", href: "/admin/orders" },
  { keys: "g e", label: "Go to Expenses", href: "/admin/expenses" },
  { keys: "g r", label: "Go to Receipts", href: "/admin/receipts" },
  { keys: "g a", label: "Go to Admins", href: "/admin/admins" },
  { keys: "g c", label: "Go to Colors", href: "/admin/colors" },
  { keys: "g d", label: "Go to Recently deleted", href: "/admin/recently-deleted" },
  { keys: "g s", label: "Go to Settings", href: "/admin/settings" },
];
