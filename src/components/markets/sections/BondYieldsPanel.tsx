"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Segmented, SourceBadge, MacroError, MacroLoading, fmt, fmtSigned } from "@/components/macro/ui";
import { YieldOverlayChart } from "@/components/macro/YieldOverlayChart";
import { BOND_TENORS, type BondTenor } from "@/data/macroTypes";
import { useMacro } from "@/hooks/useMacro";
import { BOND_COUNTRY_MAP, BOND_REGION_FILTERS, filterBondRows, sortBondRows, type BondRegionFilter, type BondSortKey } from "@/lib/macro/bonds";
import { cn } from "@/lib/cn";
import { trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

const COLUMNS: { key: BondSortKey; label: string; align: "left" | "right" }[] = [
  { key: "country", label: "Country", align: "left" },
  { key: "region", label: "Region", align: "left" },
  { key: "yield", label: "Yield %", align: "right" },
  { key: "chg1dBps", label: "1D (bps)", align: "right" },
  { key: "chg1mPct", label: "1M %", align: "right" },
  { key: "chg3mPct", label: "3M %", align: "right" },
  { key: "chg1yPct", label: "1Y %", align: "right" },
];

/** Global Government Bond Yields: overlay multi-negara + tabel sortable. */
export function BondYieldsPanel(_props: SectionProps) {
  const { data, loading, error } = useMacro();
  const [tenor, setTenor] = useState<BondTenor>("10Y");
  const [region, setRegion] = useState<BondRegionFilter>("ALL");
  const [hidden, setHidden] = useState<string[]>([]);
  const [sort, setSort] = useState<{ key: BondSortKey; dir: "asc" | "desc" }>({ key: "yield", dir: "desc" });

  const rows = useMemo(() => (data ? filterBondRows(data.bonds.rows, tenor, region) : []), [data, tenor, region]);
  const sorted = useMemo(() => sortBondRows(rows, sort.key, sort.dir), [rows, sort]);

  if (error && !data) return <MacroError message={error} />;
  if (!data) return loading ? <MacroLoading rows={6} /> : null;

  const toggleHidden = (code: string) => setHidden((h) => (h.includes(code) ? h.filter((x) => x !== code) : [...h, code]));
  const toggleSort = (key: BondSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "country" || key === "region" ? "asc" : "desc" }));

  return (
    <div data-testid="bond-yields">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Segmented label="Tenor" options={BOND_TENORS.map((t) => ({ id: t, label: t }))} value={tenor} onChange={setTenor} />
        <Segmented label="Wilayah" options={BOND_REGION_FILTERS} value={region} onChange={setRegion} />
        <div className="ml-auto flex items-center gap-2 text-[10px] text-subtle">
          <span>Seri harian 6 bulan</span>
          <SourceBadge source={data.sources.bonds} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1 px-3 pt-2" aria-label="Legend negara">
        {rows.map((r) => {
          const off = hidden.includes(r.country);
          return (
            <button
              key={r.country}
              type="button"
              onClick={() => toggleHidden(r.country)}
              aria-pressed={!off}
              title={off ? `Tampilkan ${BOND_COUNTRY_MAP[r.country].name}` : `Sembunyikan ${BOND_COUNTRY_MAP[r.country].name}`}
              className={cn(
                "flex h-6 items-center gap-1.5 rounded-sm border px-1.5 text-[11px]",
                off ? "border-line text-subtle line-through" : "border-line-strong text-fg hover:bg-hover",
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: BOND_COUNTRY_MAP[r.country].color, opacity: off ? 0.3 : 1 }} />
              <span className="num">{r.country}</span>
              <span className="num text-muted">{fmt(r.yield, 2)}</span>
            </button>
          );
        })}
      </div>

      <div className="px-1 pt-1">
        <YieldOverlayChart rows={rows} hidden={hidden} />
      </div>

      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[560px] text-xs">
          <thead>
            <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
              {COLUMNS.map((c) => (
                <th key={c.key} className={cn("px-3 py-1.5 font-medium", c.align === "right" ? "text-right" : "text-left")}>
                  <button
                    type="button"
                    onClick={() => toggleSort(c.key)}
                    className={cn("inline-flex items-center gap-0.5 uppercase hover:text-fg", sort.key === c.key && "text-fg")}
                    aria-label={`Urutkan ${c.label}`}
                  >
                    {c.label}
                    {sort.key === c.key && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const c = BOND_COUNTRY_MAP[r.country];
              return (
                <tr key={r.country} className="border-b border-line/60 last:border-0 hover:bg-hover" data-bond-row={r.country}>
                  <td className="px-3 py-1.5">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />
                    <span className="font-medium text-fg">{c.name}</span>
                    <span className="num ml-1 text-[10px] text-subtle">{r.country}{tenor}</span>
                  </td>
                  <td className="px-3 py-1.5 text-muted">{c.region}</td>
                  <td className="num px-3 py-1.5 text-right font-semibold text-fg">{fmt(r.yield, 3)}</td>
                  <td className={cn("num px-3 py-1.5 text-right", trendClass(r.chg1dBps))}>{fmtSigned(r.chg1dBps, 0)}</td>
                  {(["chg1mPct", "chg3mPct", "chg1yPct"] as const).map((k) => (
                    <td key={k} className={cn("num px-3 py-1.5 text-right", trendClass(r[k] ?? 0))}>
                      {fmtSigned(r[k], 2, "%")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-1.5 text-[10px] text-subtle">1M/3M/1Y % = perubahan relatif level yield; "—" bila yield dasar mendekati nol.</p>
    </div>
  );
}
