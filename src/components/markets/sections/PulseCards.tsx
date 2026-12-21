"use client";

import { useMergedAssets } from "@/hooks/useMarketData";
import type { Asset, MarketCode, MarketScopeId } from "@/data/types";
import { cn } from "@/lib/cn";
import { formatCompact, formatPct, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

const GROUPS: { id: string; label: string; markets: MarketCode[]; scope: MarketScopeId }[] = [
  { id: "idx", label: "IDX Stocks", markets: ["IDX"], scope: "IDX" },
  { id: "us", label: "US Equities", markets: ["US"], scope: "US" },
  { id: "crypto", label: "Crypto Spot", markets: ["CRYPTO"], scope: "CRYPTO" },
  { id: "macro", label: "Macro & Commod", markets: ["INDEX", "COMMODITIES", "FX", "BONDS"], scope: "MACRO" },
];

export interface PulseStats {
  total: number;
  up: number;
  down: number;
  flat: number;
  avgPct: number;
  volume: number;
}

export function pulseStats(assets: readonly Asset[]): PulseStats {
  const up = assets.filter((a) => a.changePct > 0).length;
  const down = assets.filter((a) => a.changePct < 0).length;
  return {
    total: assets.length,
    up,
    down,
    flat: assets.length - up - down,
    avgPct: assets.length ? assets.reduce((s, a) => s + a.changePct, 0) / assets.length : 0,
    volume: assets.reduce((s, a) => s + a.volume, 0),
  };
}

export function PulseCards({ onScopeChange }: SectionProps) {
  const assets = useMergedAssets();
  return (
    <div className="grid grid-cols-1 gap-px bg-line @xl:grid-cols-2 @4xl:grid-cols-4">
      {GROUPS.map((g) => {
        const s = pulseStats(assets.filter((a) => g.markets.includes(a.market)));
        const upPct = s.total ? (s.up / s.total) * 100 : 0;
        const downPct = s.total ? (s.down / s.total) * 100 : 0;
        return (
          <button
            key={g.id}
            type="button"
            onClick={() => onScopeChange(g.scope)}
            className="space-y-2 bg-panel px-3 py-3 text-left transition-colors hover:bg-hover"
            title={`Buka scope ${g.label}`}
          >
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-fg">{g.label}</span>
              <span className="num text-[10px] text-subtle">{s.total} simbol</span>
            </div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-hover" role="img" aria-label={`${s.up} naik, ${s.down} turun`}>
              <div className="bg-up" style={{ width: `${upPct}%` }} />
              <div className="bg-subtle/40" style={{ width: `${100 - upPct - downPct}%` }} />
              <div className="bg-down" style={{ width: `${downPct}%` }} />
            </div>
            <div className="num grid grid-cols-3 text-[11px]">
              <span className="text-up">▲ {s.up}</span>
              <span className={cn("text-center", trendClass(s.avgPct))}>Avg {formatPct(s.avgPct)}</span>
              <span className="text-right text-down">▼ {s.down}</span>
            </div>
            <div className="num text-[10px] text-muted">
              Total volume <span className="text-fg">{s.volume > 0 ? formatCompact(s.volume) : "—"}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
