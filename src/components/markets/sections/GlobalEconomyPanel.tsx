"use client";

import { useMemo, useState } from "react";
import { MacroError, MacroLoading, Segmented, SourceBadge, fmt, fmtSigned } from "@/components/macro/ui";
import { CONTINENTS, type Continent } from "@/data/macroTypes";
import { useMacro } from "@/hooks/useMacro";
import { cn } from "@/lib/cn";
import { trendClass } from "@/lib/format";
import { inflationBucket } from "@/lib/macro/inflation";
import type { SectionProps } from "./types";

type ContinentFilter = "ALL" | Continent;
const FILTERS: { id: ContinentFilter; label: string }[] = [{ id: "ALL", label: "All Continents" }, ...CONTINENTS.map((c) => ({ id: c, label: c }))];

/** Global Economy · GDP growth by continent: grid kartu negara. */
export function GlobalEconomyPanel(_props: SectionProps) {
  const { data, loading, error } = useMacro();
  const [continent, setContinent] = useState<ContinentFilter>("ALL");
  const rows = useMemo(
    () =>
      (data?.economy ?? [])
        .filter((r) => continent === "ALL" || r.continent === continent)
        .sort((a, b) => (b.gdpYoY ?? -Infinity) - (a.gdpYoY ?? -Infinity)),
    [data, continent],
  );

  if (error && !data) return <MacroError message={error} />;
  if (!data) return loading ? <MacroLoading rows={6} /> : null;

  return (
    <div data-testid="global-economy">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Segmented
          label="Benua"
          options={FILTERS.map((f) => ({
            id: f.id,
            label: (
              <>
                {f.label}{" "}
                <span className="num text-[10px] text-subtle">
                  {f.id === "ALL" ? data.economy.length : data.economy.filter((r) => r.continent === f.id).length}
                </span>
              </>
            ),
          }))}
          value={continent}
          onChange={setContinent}
        />
        <div className="ml-auto flex items-center gap-2 text-[10px] text-subtle">
          <span>diurutkan menurut GDP YoY</span>
          <SourceBadge source={data.sources.economy} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px bg-line @lg:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-6">
        {rows.map((r) => (
          <div key={r.countryCode} className="bg-panel px-3 py-2" data-economy={r.countryCode}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-semibold text-fg" title={r.name}>
                {r.name}
              </span>
              <span className="num text-[10px] text-subtle">{r.countryCode}</span>
            </div>
            <div className="text-[10px] text-subtle">{r.continent}</div>
            <dl className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
              <dt className="text-muted">GDP YoY</dt>
              <dd className={cn("num text-right font-semibold", trendClass(r.gdpYoY ?? 0))}>{fmtSigned(r.gdpYoY, 1, "%")}</dd>
              <dt className="text-muted">CPI</dt>
              <dd className="num flex items-center justify-end gap-1 text-fg">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: inflationBucket(r.cpiYoY).color }} />
                {fmt(r.cpiYoY, 1, "%")}
              </dd>
              <dt className="text-muted">10Y Yield</dt>
              <dd className="num text-right text-fg">{fmt(r.yield10Y, 2, "%")}</dd>
              <dt className="text-muted">Policy Rate</dt>
              <dd className="num text-right text-fg">{fmt(r.policyRate, 2, "%")}</dd>
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
