"use client";

import { ALL_SECTORS, getSectors } from "@/lib/market/screener";
import { cn } from "@/lib/cn";
import type { SectionProps } from "./types";

export function SectorPills({ assets, sector, onSectorChange, section }: SectionProps) {
  const sectors = getSectors(assets);
  const allLabel = section.markets?.includes("CRYPTO") ? "All categories" : "All sectors";
  const pills = [{ id: ALL_SECTORS, label: allLabel }, ...sectors.map((s) => ({ id: s, label: s }))];
  return (
    <div role="tablist" aria-label="Filter sektor" className="scrollbar-thin flex gap-1.5 overflow-x-auto px-3 py-2.5">
      {pills.map((p) => {
        const count = p.id === ALL_SECTORS ? assets.length : assets.filter((a) => a.sector.split(" · ")[0] === p.id).length;
        const active = p.id === sector;
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSectorChange(p.id)}
            className={cn(
              "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
              active ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:border-line-strong hover:text-fg",
            )}
          >
            {p.label}
            <span className="num text-[10px] text-subtle">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
