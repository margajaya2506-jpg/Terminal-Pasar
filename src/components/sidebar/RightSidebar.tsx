"use client";

import type { Asset } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { useTerminalStore } from "@/store/useTerminalStore";
import { AssetDetailPanel } from "./AssetDetailPanel";
import { Watchlist } from "./Watchlist";

interface RightSidebarProps {
  onSelect: (asset: Asset) => void;
  onOpenChart: (asset: Asset) => void;
}

export function RightSidebar({ onSelect, onOpenChart }: RightSidebarProps) {
  const open = useTerminalStore((s) => s.sidebarOpen);

  return (
    <aside
      aria-label="Watchlist dan detail aset"
      aria-hidden={!open}
      className={cn(
        "z-20 flex w-[340px] shrink-0 flex-col border-l border-line bg-panel",
        "max-lg:absolute max-lg:top-0 max-lg:right-11 max-lg:bottom-0 max-lg:shadow-2xl max-lg:shadow-black/40",
        !open && "hidden",
      )}
    >
      <div className="flex min-h-[220px] flex-[1_1_44%] flex-col">
        <Watchlist onSelect={onSelect} />
      </div>
      <div className="scrollbar-thin min-h-[240px] flex-[1_1_56%] overflow-y-auto border-t border-line">
        <AssetDetailPanel onOpenChart={onOpenChart} />
      </div>
    </aside>
  );
}
