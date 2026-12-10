"use client";

import Link from "next/link";
import { useId } from "react";

import { ADMIN_SHORTCUTS } from "@/lib/kit/admin-shortcuts";
import { kt } from "@/lib/kit/copy";
import { TEXT_SCALE_MAX, TEXT_SCALE_MIN } from "@/lib/kit/settings";
import { settingsStore, useSettings } from "@/lib/kit/store";
import { showKeys } from "@/lib/kit/shortcuts";

/**
 * The kit's Settings layout (same sections in the same order in every app): Appearance, Privacy, About. PocketClerk
 * has no Theme or Motion section because the cart is one fixed look for the students; those kit sections are off.
 * Choices live on this device only (`kit.settings` in local storage) and nothing here is sent anywhere.
 */
export function SettingsPanel() {
  const s = useSettings();
  const sizeId = useId();
  const reportsId = useId();
  const scale = s.textScale || 1;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section aria-labelledby="appearance" className="card card-border bg-base-100 p-5">
        <h2 id="appearance" className="mb-3 text-lg font-extrabold">
          {kt("appearance")}
        </h2>
        <div data-tour="text-size" className="flex flex-col gap-3">
          <label htmlFor={sizeId} className="flex flex-col gap-1">
            <span className="font-bold">{kt("textSize")}</span>
            <span className="text-sm opacity-75">{kt("textSizeHint")}</span>
          </label>
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="text-sm">
              A
            </span>
            <input
              id={sizeId}
              type="range"
              min={TEXT_SCALE_MIN}
              max={TEXT_SCALE_MAX}
              step={0.05}
              value={scale}
              onChange={(e) => settingsStore.set({ textScale: Number(e.target.value) })}
              aria-valuetext={`${Math.round(scale * 100)} percent`}
              className="range range-primary flex-1"
            />
            <span aria-hidden="true" className="text-2xl">
              A
            </span>
          </div>
          <p className="rounded-box bg-base-200 p-3">{kt("textSizeSample")}</p>
          {s.textScale === 0 ? null : (
            <div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => settingsStore.set({ textScale: 0 })}
              >
                {kt("textSizeReset")}
              </button>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="privacy" className="card card-border bg-base-100 p-5">
        <h2 id="privacy" className="mb-3 text-lg font-extrabold">
          {kt("privacy")}
        </h2>
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={reportsId} className="flex flex-col gap-1">
            <span className="font-bold">{kt("reports")}</span>
            <span className="max-w-prose text-sm opacity-75">{kt("reportsHint")}</span>
          </label>
          <input
            id={reportsId}
            type="checkbox"
            role="switch"
            className="toggle toggle-primary mt-1 shrink-0"
            checked={s.reports}
            onChange={(e) => settingsStore.set({ reports: e.target.checked })}
          />
        </div>
      </section>

      <section aria-labelledby="about" className="card card-border bg-base-100 p-5">
        <h2 id="about" className="mb-3 text-lg font-extrabold">
          {kt("about")}
        </h2>
        <div className="flex flex-col gap-4">
          <div>
            <Link href="/admin/recently-deleted" className="btn btn-outline btn-sm">
              {kt("trash")}
            </Link>
          </div>
          <div>
            <h3 className="font-bold">{kt("shortcuts")}</h3>
            <p className="mb-2 text-sm opacity-75">{kt("shortcutsHint")}</p>
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1">
              {ADMIN_SHORTCUTS.map((sc) => (
                <div key={sc.keys} className="contents">
                  <dt>
                    <kbd className="kbd kbd-sm">{showKeys(sc.keys, false)}</kbd>
                  </dt>
                  <dd>{sc.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
