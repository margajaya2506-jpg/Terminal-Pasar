"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui/Badge";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { MARKET_META, assetKey, getQuantProfile, type Asset, type QuantProfile } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatPct, formatPercentFromRatio, formatPrice, trendClass } from "@/lib/format";
import { useEodScreener } from "@/hooks/useEodScreener";
import { mergeEodRows, type EodScreenerRow } from "@/lib/eod/merge";
import { resolveAssetMeta } from "@/lib/market/symbols";
import { useMarketStore } from "@/store/useMarketStore";
import type { SectionProps } from "./types";

/** Kartu setup dari hasil EOD: prioritas Combo tertinggi, lalu keputusan LAYAK, lalu skor. */
export function topEodSetups(rows: readonly EodScreenerRow[], count = TOP_SETUPS_COUNT) {
  const rank = { LAYAK: 2, TUNGGU: 1, HINDARI: 0 } as const;
  return rows
    .filter((r) => r.fromEod && r.score !== null)
    .sort((a, b) => (b.comboScore ?? 0) - (a.comboScore ?? 0) || (b.decisionStatus ? rank[b.decisionStatus] : 0) - (a.decisionStatus ? rank[a.decisionStatus] : 0) || (b.score ?? 0) - (a.score ?? 0))
    .slice(0, count);
}

/** Model tampilan kartu (dipakai profil contoh maupun hasil EOD). */
interface SetupView {
  a: Asset;
  bias: "LONG" | "SHORT";
  pattern: string;
  grade: string;
  mlWinProb: number;
  score: number;
  quartile: 1 | 2 | 3 | 4;
  decision?: "LAYAK" | "TUNGGU" | "HINDARI" | null;
  combo?: number | null;
}

const fromProfile = (a: Asset, p: QuantProfile): SetupView => ({ a, bias: p.bias, pattern: p.pattern.code, grade: p.pattern.grade, mlWinProb: p.mlWinProb, score: p.stats.score, quartile: p.stats.quartile });
const fromEod = (r: EodScreenerRow): SetupView => ({ a: r, bias: r.bias ?? "LONG", pattern: r.pattern ?? "—", grade: r.grade ?? "C", mlWinProb: r.mlWinProb ?? 0, score: r.score ?? 0, quartile: r.quartile ?? 1, decision: r.decisionStatus, combo: r.comboScore });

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

function SetupCard({ v, active, onSelect, onOpenChart }: { v: SetupView; active: boolean; onSelect: () => void; onOpenChart: () => void }) {
  const a = v.a;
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
      <div className="flex flex-wrap items-center gap-1">
        <Badge tone={v.bias === "LONG" ? "up" : "down"}>
          {v.pattern} · {v.grade}
        </Badge>
        {v.decision && <Badge tone={v.decision === "LAYAK" ? "up" : v.decision === "TUNGGU" ? "warn" : "down"}>{v.decision}</Badge>}
        {v.combo != null && v.combo >= 3 && <Badge tone={v.combo === 4 ? "up" : "accent"}>{v.combo}/4</Badge>}
      </div>
      <div className="flex items-baseline justify-between">
        <span className="num text-[13px] font-semibold text-fg">{formatPrice(a, a.last)}</span>
        <span className={cn("num text-[11px]", trendClass(a.changePct))}>{formatPct(a.changePct)}</span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-muted">ML</span>
          <span className="num font-semibold text-accent">{formatPercentFromRatio(v.mlWinProb, 0)}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-hover">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(v.mlWinProb * 100)}%` }} />
        </div>
      </div>
      <div className="num flex items-center justify-between text-[10px] text-muted">
        <span>
          Score <span className="font-semibold text-fg">{v.score}</span>
        </span>
        <Badge tone={v.quartile === 4 ? "accent" : "neutral"}>Q{v.quartile}</Badge>
      </div>
    </div>
  );
}

/** Grid 6 kartu sinyal teratas (nama file dipertahankan demi kompatibilitas import). */
export function QuantSetupsTable({ assets, activeKey, onSelect, onOpenChart }: SectionProps) {
  const eod = useEodScreener().data;
  const liveQuotes = useMarketStore((s) => s.quotesByKey);
  // Hasil EOD scan nyata bila tersedia (scope yang memuat saham IDX); selain itu profil saat ini.
  const eodViews = useMemo(() => {
    if (!eod || eod.items.length === 0 || !assets.some((a) => a.market === "IDX")) return [];
    const rows = mergeEodRows(assets, eod, { includeExtras: true, liveQuotes, metaFor: (s) => resolveAssetMeta("IDX", s) });
    return topEodSetups(rows).map(fromEod);
  }, [assets, eod, liveQuotes]);
  const views = eodViews.length > 0 ? eodViews : topSetups(assets).map(({ a, p }) => fromProfile(a, p));
  return (
    <div className="grid grid-cols-1 gap-2 p-3 @xl:grid-cols-2 @4xl:grid-cols-3" data-source={eodViews.length > 0 ? "eod" : "profile"} data-testid="quant-setups">
      {views.map((v) => (
        <SetupCard
          key={assetKey(v.a.market, v.a.symbol)}
          v={v}
          active={activeKey === assetKey(v.a.market, v.a.symbol)}
          onSelect={() => onSelect(v.a)}
          onOpenChart={() => onOpenChart(v.a)}
        />
      ))}
    </div>
  );
}
