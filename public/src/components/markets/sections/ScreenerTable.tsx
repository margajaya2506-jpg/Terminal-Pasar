"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ChartIconButton } from "@/components/ui/ChartIconButton";
import { cn } from "@/lib/cn";
import { formatCompact, formatNumber, formatPct, formatPercentFromRatio, formatPrice, trendClass } from "@/lib/format";
import {
  ALL_SECTORS,
  defaultSortDir,
  filterRows,
  sortRows,
  toScreenerRow,
  type ScreenerSortKey,
  type SortDir,
} from "@/lib/market/screener";
import type { SectionProps } from "./types";

const COLUMNS: { key: ScreenerSortKey | null; label: string; align: "left" | "right"; title?: string }[] = [
  { key: "symbol", label: "Symbol", align: "left" },
  { key: "last", label: "Last", align: "right" },
  { key: "changePct", label: "1D %", align: "right" },
  { key: "value", label: "Value / Vol", align: "right", title: "Nilai transaksi (harga × volume) dan volume" },
  { key: "relVol", label: "Rel Vol", align: "right", title: "Volume dibanding rata-rata 20 hari (estimasi)" },
  { key: "setup", label: "Setup", align: "left", title: "Pola & grade" },
  { key: "ml", label: "ML %", align: "right" },
  { key: "score", label: "Q4", align: "right", title: "Skor kuant & kuartil" },
  { key: null, label: "Chart", align: "right" },
];

export function ScreenerTable({ assets, activeKey, onSelect, onOpenChart, sector, onSectorChange }: SectionProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: ScreenerSortKey; dir: SortDir }>({ key: "score", dir: -1 });

  const allRows = useMemo(() => assets.map(toScreenerRow), [assets]);
  const rows = useMemo(
    () => sortRows(filterRows(allRows, { sector, query }), sort.key, sort.dir),
    [allRows, sector, query, sort],
  );

  const toggleSort = (key: ScreenerSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: defaultSortDir(key) }));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="flex h-7 w-full max-w-xs items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2 focus-within:border-accent">
          <Search className="h-3.5 w-3.5 shrink-0 text-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari simbol, nama, sektor…"
            aria-label="Cari di screener"
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-subtle"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Hapus pencarian" className="text-subtle hover:text-fg">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {sector !== ALL_SECTORS && (
          <button
            type="button"
            onClick={() => onSectorChange(ALL_SECTORS)}
            className="flex h-6 items-center gap-1 rounded-full border border-accent/50 bg-accent-soft px-2 text-[11px] text-accent"
            title="Hapus filter sektor"
          >
            Sektor: {sector} <X className="h-3 w-3" />
          </button>
        )}
        <span className="num ml-auto text-[10px] text-subtle" data-testid="screener-count">
          {rows.length} / {allRows.length} simbol
        </span>
      </div>

      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[860px] text-xs">
          <thead className="sticky top-0 bg-panel">
            <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
              {COLUMNS.map((c) => (
                <th key={c.label} title={c.title} className={cn("px-3 py-1.5 font-medium", c.align === "right" ? "text-right" : "text-left")}>
                  {c.key ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key as ScreenerSortKey)}
                      aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                      className={cn("inline-flex items-center gap-1 uppercase hover:text-fg", sort.key === c.key && "text-fg")}
                    >
                      {c.label}
                      {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-3 py-8 text-center text-[11px] text-muted">
                  Tidak ada simbol yang cocok dengan filter.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr
                key={r.key}
                onClick={() => onSelect(r)}
                className={cn("cursor-pointer border-b border-line/60 last:border-0 hover:bg-hover", activeKey === r.key && "bg-hover")}
              >
                <td className="max-w-[240px] px-3 py-1.5">
                  <div className="num font-semibold text-fg">{r.symbol}</div>
                  <div className="truncate text-[10px] text-subtle">
                    {r.name} · {r.sectorGroup}
                  </div>
                </td>
                <td className="num px-3 py-1.5 text-right text-fg">{formatPrice(r, r.last)}</td>
                <td className={cn("num px-3 py-1.5 text-right", trendClass(r.changePct))}>{formatPct(r.changePct)}</td>
                <td className="num px-3 py-1.5 text-right">
                  <div className="text-fg">{r.value > 0 ? formatCompact(r.value) : "—"}</div>
                  <div className="text-[10px] text-subtle">{formatCompact(r.volume)}</div>
                </td>
                <td className={cn("num px-3 py-1.5 text-right", r.relVol !== null && r.relVol >= 1.5 ? "text-warn" : "text-muted")}>
                  {r.relVol !== null ? `${formatNumber(r.relVol, 2)}×` : "—"}
                </td>
                <td className="px-3 py-1.5">
                  {r.pattern && r.grade && (
                    <Badge tone={r.bias === "SHORT" ? "down" : "up"}>
                      {r.pattern} · {r.grade}
                    </Badge>
                  )}
                </td>
                <td className="num px-3 py-1.5 text-right text-fg">{r.mlWinProb !== null ? formatPercentFromRatio(r.mlWinProb, 0) : "—"}</td>
                <td className="num px-3 py-1.5 text-right">
                  <span className="font-semibold text-accent">{r.score ?? "—"}</span>
                  {r.quartile === 4 && <span className="ml-1 text-[10px] text-accent">Q4</span>}
                </td>
                <td className="px-2 py-1 text-right">
                  <ChartIconButton symbol={r.symbol} onClick={() => onOpenChart(r)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
