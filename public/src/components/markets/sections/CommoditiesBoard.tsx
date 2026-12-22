"use client";

import { useState } from "react";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { assetKey, type Asset } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatChange, formatPct, formatPrice, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

export type CommodityGroup = "Energy" | "Metals" | "Agriculture";
export const COMMODITY_GROUPS: CommodityGroup[] = ["Energy", "Metals", "Agriculture"];

/** Kelompokkan berdasarkan sektor registry. */
export function commodityGroup(a: Pick<Asset, "sector">): CommodityGroup {
  const s = a.sector.toLowerCase();
  if (s.includes("energy")) return "Energy";
  if (s.includes("metal")) return "Metals";
  return "Agriculture";
}

export function CommoditiesBoard({ section, assets, activeKey, onSelect, onOpenChart }: SectionProps) {
  const [group, setGroup] = useState<CommodityGroup>("Energy");
  const compact = section.span === "third";
  const rows = assets.filter((a) => commodityGroup(a) === group);

  return (
    <div>
      <div className="flex gap-0.5 border-b border-line px-2 py-1.5" role="tablist" aria-label="Kelompok komoditas">
        {COMMODITY_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={g === group}
            onClick={() => setGroup(g)}
            className={cn(
              "h-6 flex-1 rounded-sm text-[11px] font-medium",
              g === group ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
            )}
          >
            {g} <span className="num text-[10px] text-subtle">{assets.filter((a) => commodityGroup(a) === g).length}</span>
          </button>
        ))}
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
            <th className="px-3 py-1.5 text-left font-medium">Symbol</th>
            {!compact && <th className="px-3 py-1.5 text-left font-medium">Name</th>}
            <th className="px-3 py-1.5 text-right font-medium">Last</th>
            {!compact && <th className="px-3 py-1.5 text-right font-medium">Chg</th>}
            <th className="px-3 py-1.5 text-right font-medium">1D %</th>
            <th className="w-8 px-2 py-1.5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const key = assetKey(a.market, a.symbol);
            return (
              <tr
                key={key}
                onClick={() => onSelect(a)}
                className={cn("cursor-pointer border-b border-line/60 last:border-0 hover:bg-hover", activeKey === key && "bg-hover")}
              >
                <td className="px-3 py-1.5">
                  <span className="num font-semibold text-fg">{a.symbol}</span>
                  {compact && <div className="truncate text-[10px] text-subtle">{a.name}</div>}
                </td>
                {!compact && <td className="max-w-[220px] truncate px-3 py-1.5 text-muted">{a.name}</td>}
                <td className="num px-3 py-1.5 text-right text-fg">
                  {formatPrice(a, a.last)}
                  <span className="ml-1 text-[10px] text-subtle">{a.currency}</span>
                </td>
                {!compact && <td className={cn("num px-3 py-1.5 text-right", trendClass(a.change))}>{formatChange(a, a.change)}</td>}
                <td className={cn("num px-3 py-1.5 text-right", trendClass(a.changePct))}>{formatPct(a.changePct)}</td>
                <td className="px-2 py-1 text-right">
                  <ChartIconButton symbol={a.symbol} onClick={() => onOpenChart(a)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
