"use client";

import { useMemo } from "react";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { GLOBAL_COMPANIES, GLOBAL_COMPANIES_AS_OF, type GlobalCompany } from "@/data/globalCompanies";
import type { Asset } from "@/data/types";
import { useAssetMap } from "@/hooks/useMarketData";
import { cn } from "@/lib/cn";
import { formatNumber, formatPct, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

export function formatUsdCap(v: number) {
  if (v >= 1e12) return `$${formatNumber(v / 1e12, 2)}T`;
  if (v >= 1e9) return `$${formatNumber(v / 1e9, 1)}B`;
  return `$${formatNumber(v / 1e6, 0)}M`;
}

export interface WorldRow extends GlobalCompany {
  asset?: Asset;
  liveLast: number;
  liveChangePct: number;
  liveCap: number;
}

/** Gabungkan daftar statis dengan quote live (jika emiten ada di registry), lalu urutkan ulang per market cap. */
export function buildWorldRows(assetMap: Record<string, Asset>, list = GLOBAL_COMPANIES): WorldRow[] {
  return list
    .map((c) => {
      const asset = c.assetKey ? assetMap[c.assetKey] : undefined;
      if (!asset) return { ...c, asset, liveLast: c.last, liveChangePct: c.changePct, liveCap: c.marketCapUsd };
      return {
        ...c,
        asset,
        liveLast: asset.last,
        liveChangePct: asset.changePct,
        liveCap: c.marketCapUsd * (asset.last / c.last),
      };
    })
    .sort((a, b) => b.liveCap - a.liveCap)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export function WorldBiggestTable({ activeKey, onSelect, onOpenChart }: SectionProps) {
  const assetMap = useAssetMap();
  const rows = useMemo(() => buildWorldRows(assetMap), [assetMap]);

  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[760px] text-xs">
        <thead>
          <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
            <th className="w-10 px-3 py-1.5 text-right font-medium">#</th>
            <th className="px-3 py-1.5 text-left font-medium">Company</th>
            <th className="px-3 py-1.5 text-left font-medium">Exchange · Country</th>
            <th className="px-3 py-1.5 text-left font-medium">Sector</th>
            <th className="px-3 py-1.5 text-right font-medium">Market Cap</th>
            <th className="px-3 py-1.5 text-right font-medium">Last</th>
            <th className="px-3 py-1.5 text-right font-medium">1D %</th>
            <th className="w-10 px-2 py-1.5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const clickable = !!r.asset;
            return (
              <tr
                key={r.ticker}
                onClick={clickable ? () => onSelect(r.asset!) : undefined}
                title={clickable ? `Buka detail ${r.ticker}` : "Belum ada di registry terminal"}
                className={cn(
                  "border-b border-line/60 last:border-0",
                  clickable ? "cursor-pointer hover:bg-hover" : "opacity-80",
                  r.assetKey && r.assetKey === activeKey && "bg-hover",
                )}
              >
                <td className="num px-3 py-1.5 text-right text-subtle">{r.rank}</td>
                <td className="px-3 py-1.5">
                  <span className="font-medium text-fg">{r.name}</span>
                  <span className="num ml-1.5 text-[10px] text-subtle">{r.ticker}</span>
                </td>
                <td className="px-3 py-1.5 text-muted">
                  {r.exchange} · {r.country}
                </td>
                <td className="px-3 py-1.5 text-muted">{r.sector}</td>
                <td className="num px-3 py-1.5 text-right font-semibold text-fg">{formatUsdCap(r.liveCap)}</td>
                <td className="num px-3 py-1.5 text-right text-fg">
                  {formatNumber(r.liveLast, r.liveLast >= 1000 ? 0 : 2)}
                  <span className="ml-1 text-[10px] text-subtle">{r.currency}</span>
                </td>
                <td className={cn("num px-3 py-1.5 text-right", trendClass(r.liveChangePct))}>{formatPct(r.liveChangePct)}</td>
                <td className="px-2 py-1 text-right">
                  {r.asset && <ChartIconButton symbol={r.ticker} onClick={() => onOpenChart(r.asset!)} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-3 py-1.5 text-[10px] text-subtle">
        Market cap acuan {GLOBAL_COMPANIES_AS_OF} (data contoh). Emiten yang ada di terminal mengikuti harga live.
      </p>
    </div>
  );
}
