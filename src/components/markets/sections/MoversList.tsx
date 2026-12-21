"use client";

import { useState } from "react";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { assetKey, type Asset, type MarketScopeId } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatCompact, formatNumber, formatPct, formatPrice, trendClass } from "@/lib/format";
import { MOVERS_TABS, rankMovers, type MoversTab } from "@/lib/market/movers";
import { pctBelow52wHigh, relVolume, toScreenerRow, tradedValue } from "@/lib/market/screener";
import type { SectionProps } from "./types";

const VIEW_ALL_SCOPE: Partial<Record<string, MarketScopeId>> = { IDX: "IDX", US: "US", CRYPTO: "CRYPTO" };

function metric(a: Asset, tab: MoversTab) {
  switch (tab) {
    case "value":
      return { text: formatCompact(tradedValue(a)), cls: "text-fg" };
    case "trending": {
      const rv = relVolume(a);
      return { text: rv ? `${formatNumber(rv, 1)}× vol` : formatPct(a.changePct), cls: rv ? "text-fg" : trendClass(a.changePct) };
    }
    case "quant4":
      return { text: `Q4 · ${toScreenerRow(a).score ?? "—"}`, cls: "text-accent" };
    case "high52": {
      const d = pctBelow52wHigh(a) ?? 0;
      return { text: d < 0.05 ? "di high" : `−${formatNumber(d, 1)}%`, cls: "text-up" };
    }
    default:
      return { text: formatPct(a.changePct), cls: trendClass(a.changePct) };
  }
}

export function MoversList({ section, assets, activeKey, onSelect, onOpenChart, onScopeChange }: SectionProps) {
  const [tab, setTab] = useState<MoversTab>("gainers");
  const rows = rankMovers(assets, tab, 5);
  const target = VIEW_ALL_SCOPE[section.markets?.[0] ?? ""];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <div className="scrollbar-thin flex min-w-0 flex-1 gap-0.5 overflow-x-auto" role="tablist" aria-label={`Movers ${section.title}`}>
          {MOVERS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "h-6 shrink-0 rounded-sm px-1.5 text-[10px] font-medium whitespace-nowrap",
                tab === t.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        {target && (
          <button
            type="button"
            onClick={() => onScopeChange(target)}
            className="shrink-0 px-1 text-[10px] font-medium text-accent hover:underline"
          >
            View all →
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-6 text-center text-[11px] text-subtle">Tidak ada simbol untuk tab ini.</p>
      ) : (
        <ul>
          {rows.map((a, i) => {
            const key = assetKey(a.market, a.symbol);
            const m = metric(a, tab);
            return (
              <li key={key}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(a)}
                  onKeyDown={(e) => e.key === "Enter" && onSelect(a)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 text-xs outline-none hover:bg-hover focus-visible:bg-hover",
                    activeKey === key && "bg-hover",
                  )}
                >
                  <span className="num w-4 text-[10px] text-subtle">{i + 1}</span>
                  <span className="num w-20 shrink-0 truncate font-semibold text-fg">{a.symbol}</span>
                  <span className="num min-w-0 flex-1 truncate text-right text-fg">{formatPrice(a, a.last)}</span>
                  <span className={cn("num w-20 text-right", m.cls)}>{m.text}</span>
                  <ChartIconButton symbol={a.symbol} onClick={() => onOpenChart(a)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
