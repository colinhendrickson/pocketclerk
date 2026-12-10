import { HelpPanel } from "../_help/help-panel";
import { requireAdmin } from "../require-admin";
import { SettingsPanel } from "./settings-panel";

export const dynamic = "force-dynamic";

/** Per-device choices: text size, anonymous error reports, and the keyboard shortcuts. */
export default async function AdminSettingsPage() {
  await requireAdmin();

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-extrabold">Settings</h1>
        <p className="max-w-prose opacity-75">
          These apply to the device you are using now. The cart iPad keeps its own.
        </p>
      </header>

      <HelpPanel route="/admin/settings" />

      <SettingsPanel />
    </main>
  );
}
