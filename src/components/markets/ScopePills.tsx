"use client";

import { MARKET_SCOPES, type MarketScopeId } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";

export function ScopePills({ active, onChange }: { active: MarketScopeId; onChange: (id: MarketScopeId) => void }) {
  return (
    <div role="tablist" aria-label="Scope pasar" className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {MARKET_SCOPES.map((s) => {
        const isActive = s.id === active;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(s.id)}
            className={cn(
              "h-7 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
              isActive
                ? "border-accent bg-accent text-white"
                : "border-line bg-panel text-muted hover:border-line-strong hover:text-fg",
            )}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
