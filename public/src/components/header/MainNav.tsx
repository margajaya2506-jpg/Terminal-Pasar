"use client";

import { Bitcoin, CandlestickChart, Flag, Globe2, LayoutGrid, Landmark, type LucideIcon } from "lucide-react";
import type { MarketScopeId } from "@/data/mockMarketData";
import type { RouteState } from "@/lib/routing";
import { cn } from "@/lib/cn";

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  isActive: (r: RouteState) => boolean;
}

const SCOPE_NAV: MarketScopeId[] = ["IDX", "US", "CRYPTO", "MACRO"];

export const NAV_ITEMS: (NavItem & { scope?: MarketScopeId })[] = [
  {
    id: "markets",
    label: "Markets",
    icon: LayoutGrid,
    scope: "ALL",
    isActive: (r) => r.view === "markets" && !SCOPE_NAV.includes(r.scope),
  },
  { id: "superchart", label: "Supercharts", icon: CandlestickChart, isActive: (r) => r.view === "superchart" },
  { id: "idx", label: "IDX", icon: Flag, scope: "IDX", isActive: (r) => r.view === "markets" && r.scope === "IDX" },
  { id: "us", label: "US", icon: Landmark, scope: "US", isActive: (r) => r.view === "markets" && r.scope === "US" },
  { id: "crypto", label: "Crypto", icon: Bitcoin, scope: "CRYPTO", isActive: (r) => r.view === "markets" && r.scope === "CRYPTO" },
  { id: "macro", label: "Macro", icon: Globe2, scope: "MACRO", isActive: (r) => r.view === "markets" && r.scope === "MACRO" },
];

interface MainNavProps {
  route: RouteState;
  onMarkets: (scope: MarketScopeId) => void;
  onSuperchart: () => void;
}

export function MainNav({ route, onMarkets, onSuperchart }: MainNavProps) {
  return (
    <nav aria-label="Navigasi utama" className="scrollbar-thin flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(route);
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => (item.scope ? onMarkets(item.scope) : onSuperchart())}
            className={cn(
              "relative flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
              active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{item.label}</span>
            {active && <span className="absolute inset-x-2 -bottom-[9px] h-0.5 rounded-full bg-accent" />}
          </button>
        );
      })}
    </nav>
  );
}
