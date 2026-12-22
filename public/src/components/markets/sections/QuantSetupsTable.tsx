"use client";

import { Badge } from "@/components/ui/Badge";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { MARKET_META, assetKey, getQuantProfile, type Asset, type QuantProfile } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatPct, formatPercentFromRatio, formatPrice, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

export const TOP_SETUPS_COUNT = 6;

/** 6 setup dengan skor kuant tertinggi. */
export function topSetups(assets: readonly Asset[], count = TOP_SETUPS_COUNT) {
  return assets
    .flatMap((a) => {
      const p = getQuantProfile(assetKey(a.market, a.symbol), a.last);
      return p ? [{ a, p }] : [];
    })
    .sort((x, y) => y.p.stats.score - x.p.stats.score || y.p.mlWinProb - x.p.mlWinProb)
    .slice(0, count);
}

function SetupCard({ a, p, active, onSelect, onOpenChart }: { a: Asset; p: QuantProfile; active: boolean; onSelect: () => void; onOpenChart: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      data-testid="setup-card"
      className={cn(
        "flex cursor-pointer flex-col gap-2 rounded-md border bg-panel-2 p-3 outline-none transition-colors hover:border-line-strong focus-visible:border-accent",
        active ? "border-accent" : "border-line",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="num text-sm font-bold text-fg">{a.symbol}</span>
            <Badge>{MARKET_META[a.market].badge}</Badge>
          </div>
          <p className="truncate text-[10px] text-muted">{a.name}</p>
        </div>
        <ChartIconButton symbol={a.symbol} onClick={onOpenChart} />
      </div>
      <Badge tone={p.bias === "LONG" ? "up" : "down"} className="self-start">
        {p.pattern.code} · {p.pattern.grade}
      </Badge>
      <div className="flex items-baseline justify-between">
        <span className="num text-[13px] font-semibold text-fg">{formatPrice(a, a.last)}</span>
        <span className={cn("num text-[11px]", trendClass(a.changePct))}>{formatPct(a.changePct)}</span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-muted">ML</span>
          <span className="num font-semibold text-accent">{formatPercentFromRatio(p.mlWinProb, 0)}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-hover">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(p.mlWinProb * 100)}%` }} />
        </div>
      </div>
      <div className="num flex items-center justify-between text-[10px] text-muted">
        <span>
          Score <span className="font-semibold text-fg">{p.stats.score}</span>
        </span>
        <Badge tone={p.stats.quartile === 4 ? "accent" : "neutral"}>Q{p.stats.quartile}</Badge>
      </div>
    </div>
  );
}

/** Grid 6 kartu sinyal teratas (nama file dipertahankan demi kompatibilitas import). */
export function QuantSetupsTable({ assets, activeKey, onSelect, onOpenChart }: SectionProps) {
  const rows = topSetups(assets);
  return (
    <div className="grid grid-cols-1 gap-2 p-3 @xl:grid-cols-2 @4xl:grid-cols-3">
      {rows.map(({ a, p }) => (
        <SetupCard
          key={assetKey(a.market, a.symbol)}
          a={a}
          p={p}
          active={activeKey === assetKey(a.market, a.symbol)}
          onSelect={() => onSelect(a)}
          onOpenChart={() => onOpenChart(a)}
        />
      ))}
    </div>
  );
}
