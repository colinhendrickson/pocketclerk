import { kt } from "@/lib/kit/copy";
import { daysLeft, KEEP_DAYS } from "@/lib/kit/trash";
import { listRecentlyDeleted } from "@/lib/recently-deleted";

import { HelpPanel } from "../_help/help-panel";
import { requireAdmin } from "../require-admin";
import { DeletedList } from "./deleted-list";

export const dynamic = "force-dynamic";

/**
 * Recently Deleted (kit standard): everything taken off in the last 7 days, restorable. Nothing is erased, so
 * the words say "taken off" and "restore", never "gone".
 */
export default async function RecentlyDeletedPage() {
  await requireAdmin();
  const rows = await listRecentlyDeleted();
  const now = Date.now();
  const views = rows.map((r) => ({
    kind: r.kind,
    id: r.id,
    label: r.label,
    kindLabel: r.kindLabel,
    daysLeft: daysLeft(r.deletedAt.getTime(), now),
  }));

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-extrabold">{kt("trash")}</h1>
        <p className="max-w-prose opacity-75">{kt("trashKeeps", { days: KEEP_DAYS })}</p>
      </header>

      <HelpPanel route="/admin/recently-deleted" />

      <section data-tour="deleted-list" aria-label={kt("trash")} className="card card-border max-w-2xl bg-base-100">
        <DeletedList rows={views} />
      </section>
    </main>
  );
}
