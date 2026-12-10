"use client";

import { Coffee, ClipboardList, LogOut, Package, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { BigButton } from "@/components";

/**
 * The five dashboard actions. Only the most frequent one (starting an order) is
 * `primary`. A client component because BigButton takes a callback, not an
 * href.
 */
export function DashboardActions() {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tapped, setTapped] = useState<string | null>(null);

  /** The tapped tile shows pressed in the same frame; the route follows. */
  function go(href: string) {
    setTapped(href);
    startTransition(() => router.push(href));
  }

  return (
    // DESIGN.md §3: below md, actions stack full width with Clock out pinned
    // to the bottom.
    <div className="flex flex-1 flex-col gap-4">
      <BigButton
        variant="primary"
        icon={Coffee}
        busy={tapped === "/shift/order"}
        onClick={() => go("/shift/order")}
        className="min-h-[88px] md:min-h-[160px]"
      >
        Start classroom order
      </BigButton>

      <div className="flex flex-1 flex-col gap-4 md:grid md:flex-none md:grid-cols-2">
        <BigButton
          layout="tile"
          icon={ClipboardList}
          busy={tapped === "/shift/orders"}
        onClick={() => go("/shift/orders")}
        >
          Today&rsquo;s orders
        </BigButton>
        <BigButton
          layout="tile"
          icon={Package}
          busy={tapped === "/shift/inventory"}
        onClick={() => go("/shift/inventory")}
        >
          Inventory
        </BigButton>
        <BigButton layout="tile" icon={Clock} disabled>
          My shift
        </BigButton>
        <BigButton
          layout="tile"
          variant="clockOut"
          icon={LogOut}
          className="mt-auto md:mt-0"
          busy={tapped === "/shift/clock-out"}
        onClick={() => go("/shift/clock-out")}
        >
          Clock out
        </BigButton>
      </div>
    </div>
  );
}
