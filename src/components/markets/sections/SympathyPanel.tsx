"use client";

import { useMemo, useState } from "react";
import { GitBranch } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { SYMPATHY_GROUPS } from "@/data/sympathyGroups";
import type { Asset, LiveQuote } from "@/data/types";
import { useEodScreener } from "@/hooks/useEodScreener";
import { cn } from "@/lib/cn";
import { formatNumber, formatPct, trendClass } from "@/lib/format";
import { mergeAsset } from "@/lib/market/mergeAsset";
import { computeSympathyPlays, type SympathyAsset } from "@/lib/market/sympathy";
import { resolveAssetMeta } from "@/lib/market/symbols";
import { useMarketStore } from "@/store/useMarketStore";

export const SYMPATHY_NOTE = "Sympathy play bersifat observasi korelasi grup, bukan jaminan ikut naik.";

interface SympathyPanelProps {
  onSelect: (asset: Asset) => void;
  onOpenChart: (asset: Asset) => void;
}

/** Sympathy Screener (leader–laggard) untuk grup saham BEI: %Chg live diutamakan, lalu EOD scan. */
export function SympathyPanel({ onSelect, onOpenChart }: SympathyPanelProps) {
  const quotes = useMarketStore((s) => s.quotesByKey);
  const eod = useEodScreener().data;
  const [groupId, setGroupId] = useState<string>("ALL");

  const { data, assetOf } = useMemo(() => {
    const eodBy = new Map((eod?.items ?? []).map((it) => [it.symbol, it]));
    const data: Record<string, SympathyAsset> = {};
    const quoteOf: Record<string, LiveQuote> = {};
    for (const sym of new Set(SYMPATHY_GROUPS.flatMap((g) => g.symbols))) {
      const live = quotes[`IDX:${sym}`];
      if (live && live.source !== "mock" && live.last > 0) {
        data[sym] = { symbol: sym, changePct: live.changePct, last: live.last, source: "live" };
        quoteOf[sym] = live;
        continue;
      }
      const it = eodBy.get(sym);
      if (it) {
        data[sym] = { symbol: sym, changePct: it.changePct, last: it.close, source: "eod" };
        quoteOf[sym] = { key: `IDX:${sym}`, last: it.close, changePct: it.changePct, change: it.close - it.close / (1 + it.changePct / 100), prevClose: it.close / (1 + it.changePct / 100), volume: it.volume, asOf: eod?.generatedAt ?? "", source: "mock" };
      }
    }
    const assetOf = (sym: string): Asset | null => {
      const meta = resolveAssetMeta("IDX", sym);
      return meta ? mergeAsset(meta, quoteOf[sym]) : null;
    };
    return { data, assetOf };
  }, [quotes, eod]);

  const plays = useMemo(() => computeSympathyPlays(data, SYMPATHY_GROUPS), [data]);
  const shown = groupId === "ALL" ? plays : plays.filter((p) => p.group.id === groupId);
  const hasData = Object.keys(data).length > 0;
  const open = (sym: string, chart = false) => {
    const a = assetOf(sym);
    if (a) (chart ? onOpenChart : onSelect)(a);
  };

  return (
    <section className="rounded-md border border-line bg-panel" data-testid="sympathy-panel" aria-label="Sympathy Screener">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <GitBranch className="h-3.5 w-3.5 text-accent" />
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-fg">Sympathy Screener · Leader–Laggard</h2>
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Filter grup" data-testid="sympathy-filter" className="ml-auto h-7 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent">
          <option value="ALL">Semua grup</option>
          {SYMPATHY_GROUPS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </header>
      {!hasData ? (
        <p className="px-3 py-4 text-xs text-muted">Data harga grup belum tersedia (butuh quote live atau hasil EOD scan).</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 p-3 @xl:grid-cols-2 @4xl:grid-cols-3">
          {shown.map((p) => (
            <div key={p.group.id} className="flex flex-col gap-2 rounded-md border border-line bg-panel-2 p-2.5" data-testid="sympathy-group" data-group={p.group.id}>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-fg">{p.group.name}</span>
                <span className="ml-auto text-[10px] text-subtle">{p.members.length}/{p.group.symbols.length} data</span>
              </div>
              {p.leader ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => open(p.leader!.symbol)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open(p.leader!.symbol))}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-up/40 bg-up-soft/50 px-2 py-1.5 hover:border-up"
                  data-testid="sympathy-leader"
                  data-symbol={p.leader.symbol}
                >
                  <Badge tone="up">LEADER</Badge>
                  <span className="num text-sm font-bold text-fg">{p.leader.symbol}</span>
                  <span className="num ml-auto text-xs font-semibold text-up">{formatPct(p.leader.changePct)}</span>
                  <ChartIconButton symbol={p.leader.symbol} onClick={() => open(p.leader!.symbol, true)} />
                </div>
              ) : (
                <p className="rounded-md border border-dashed border-line px-2 py-1.5 text-[11px] text-muted" data-testid="sympathy-no-leader">
                  Belum ada leader aktif (kenaikan tertinggi di bawah +2%).
                </p>
              )}
              {p.laggards.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-subtle">
                      <th className="py-0.5 text-left font-medium">Laggard</th>
                      <th className="py-0.5 text-right font-medium">1D %</th>
                      <th className="py-0.5 text-right font-medium">Gap vs Leader</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {p.laggards.map((l) => (
                      <tr key={l.symbol} onClick={() => open(l.symbol)} className="cursor-pointer border-t border-line/60 hover:bg-hover" data-testid="sympathy-laggard" data-symbol={l.symbol}>
                        <td className="num py-1 font-semibold text-fg">
                          {l.symbol}
                          {l.source === "eod" && <span className="ml-1 text-[9px] font-normal text-subtle">EOD</span>}
                        </td>
                        <td className={cn("num py-1 text-right", trendClass(l.changePct))}>{formatPct(l.changePct)}</td>
                        <td className="num py-1 text-right text-warn">−{formatNumber(l.lagGapPct, 2)} pp</td>
                        <td className="py-0.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <ChartIconButton symbol={l.symbol} onClick={() => open(l.symbol, true)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-[10px] text-subtle">{p.note}</p>
            </div>
          ))}
        </div>
      )}
      <p className="border-t border-line px-3 py-1.5 text-[10px] text-subtle" data-testid="sympathy-note">
        {SYMPATHY_NOTE}
      </p>
    </section>
  );
}
