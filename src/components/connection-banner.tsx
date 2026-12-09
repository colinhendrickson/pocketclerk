"use client";

import { CircleCheck, CloudOff, RefreshCw, TriangleAlert, WifiOff } from "lucide-react";

import type { Link } from "@/lib/offline/connectivity";

export interface ConnectionBannerProps {
  link: Link;
  /** Orders saved on this iPad and not yet confirmed. */
  waiting: number;
  /** Orders a person has to look at. */
  attention: number;
  syncing: boolean;
  /** False when the browser would lose saved orders on reload. */
  durable: boolean;
  /** True for a few seconds after the last waiting order was sent. */
  justSynced: boolean;
  onOpen: () => void;
}

function orders(count: number): string {
  return count === 1 ? "1 order" : `${count} orders`;
}

/**
 * The connection state on every student screen (DESIGN.md §4). It says nothing
 * while all is well. When the Wi-Fi is down or slow it says what still works
 * and where the sales are, and it never blocks the screen under it. Static by
 * design: no motion except what a tap causes.
 */
export function ConnectionBanner({
  link,
  waiting,
  attention,
  syncing,
  durable,
  justSynced,
  onOpen,
}: ConnectionBannerProps) {
  let text: string | null = null;
  let Icon = WifiOff;
  let tone = "alert-warning";

  if (link === "offline") {
    text =
      waiting === 0
        ? "No Wi-Fi. You can keep taking orders. They are saved on this iPad."
        : `No Wi-Fi. ${orders(waiting)} saved on this iPad. They send when it is back.`;
    if (!durable && waiting > 0) text += " Do not close or reload this page.";
  } else if (waiting > 0) {
    Icon = syncing ? RefreshCw : CloudOff;
    text = syncing
      ? `Sending ${orders(waiting)} saved on this iPad…`
      : `${orders(waiting)} saved on this iPad. Sending soon.`;
    tone = "alert-info";
  } else if (link === "slow") {
    Icon = CloudOff;
    text = "Slow connection. Orders may take a moment to save.";
  } else if (justSynced) {
    Icon = CircleCheck;
    text = "All saved orders were sent.";
    tone = "alert-success";
  }

  if (!text && attention === 0) return null;

  return (
    <div className="flex flex-col">
      {text ? (
        <div
          role="status"
          className={`alert ${tone} rounded-none text-[18px] font-bold`}
        >
          <Icon size={28} aria-hidden="true" />
          <span>{text}</span>
          {waiting > 0 ? (
            <button type="button" className="btn btn-ghost min-h-[60px] text-[18px]" onClick={onOpen}>
              See orders
            </button>
          ) : null}
        </div>
      ) : null}
      {attention > 0 ? (
        <div role="alert" className="alert alert-error rounded-none text-[18px] font-bold">
          <TriangleAlert size={28} aria-hidden="true" />
          <span>
            {attention === 1 ? "1 order needs a teacher." : `${attention} orders need a teacher.`}
          </span>
          <button type="button" className="btn min-h-[60px] text-[18px]" onClick={onOpen}>
            See orders
          </button>
        </div>
      ) : null}
    </div>
  );
}
