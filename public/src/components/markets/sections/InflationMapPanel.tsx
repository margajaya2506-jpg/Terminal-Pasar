"use client";

import { useMemo, useState } from "react";
import { MacroError, MacroLoading, SourceBadge, fmt, fmtSigned } from "@/components/macro/ui";
import { MAJOR_ECONOMIES } from "@/data/macroData";
import type { EconomyRow } from "@/data/macroTypes";
import { WORLD_COUNTRIES, WORLD_VIEWBOX } from "@/data/geo/worldMap";
import { useMacro } from "@/hooks/useMacro";
import { cn } from "@/lib/cn";
import { trendClass } from "@/lib/format";
import { INFLATION_BUCKETS, inflationBucket } from "@/lib/macro/inflation";
import type { SectionProps } from "./types";

function DetailCard({ row, name }: { row: EconomyRow | null; name: string }) {
  return (
    <div className="w-48 rounded-md border border-line-strong bg-panel/95 p-2.5 text-[11px] shadow-lg backdrop-blur" data-testid="inflation-detail">
      <div className="mb-1 font-semibold text-fg">{row?.name ?? name}</div>
      {row ? (
        <dl className="grid grid-cols-2 gap-y-0.5">
          <dt className="text-muted">CPI YoY</dt>
          <dd className="num text-right font-semibold text-fg">{fmt(row.cpiYoY, 1, "%")}</dd>
          <dt className="text-muted">Policy Rate</dt>
          <dd className="num text-right text-fg">{fmt(row.policyRate, 2, "%")}</dd>
          <dt className="text-muted">GDP YoY</dt>
          <dd className={cn("num text-right", trendClass(row.gdpYoY ?? 0))}>{fmtSigned(row.gdpYoY, 1, "%")}</dd>
        </dl>
      ) : (
        <p className="text-subtle">No Data</p>
      )}
    </div>
  );
}

/** Peta inflasi dunia (choropleth SVG lokal, tanpa tile server). */
export function InflationMapPanel(_props: SectionProps) {
  const { data, loading, error } = useMacro();
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const byIso = useMemo(() => {
    const m = new Map<string, EconomyRow>();
    for (const r of data?.economy ?? []) if (r.isoNumeric) m.set(r.isoNumeric, r);
    return m;
  }, [data]);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const shape of WORLD_COUNTRIES) {
      const id = inflationBucket(byIso.get(shape.id)?.cpiYoY).id;
      c.set(id, (c.get(id) ?? 0) + 1);
    }
    return c;
  }, [byIso]);

  if (error && !data) return <MacroError message={error} />;
  if (!data) return loading ? <MacroLoading rows={8} /> : null;

  const activeId = hover ?? selected;
  const activeShape = activeId ? WORLD_COUNTRIES.find((c) => c.id === activeId) : undefined;
  const telemetry = MAJOR_ECONOMIES.map((code) => data.economy.find((r) => r.countryCode === code)).filter((r): r is EconomyRow => !!r);

  return (
    <div data-testid="inflation-map">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2" aria-label="Legenda inflasi">
        {INFLATION_BUCKETS.map((b) => (
          <span key={b.id} className="flex items-center gap-1 text-[11px] text-muted" data-bucket={b.id}>
            <span className="h-2.5 w-4 rounded-sm border border-line" style={{ background: b.color }} />
            {b.label}
            <span className="num text-[10px] text-subtle">{counts.get(b.id) ?? 0}</span>
          </span>
        ))}
        <div className="ml-auto">
          <SourceBadge source={data.sources.economy} />
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${WORLD_VIEWBOX.width} ${WORLD_VIEWBOX.height}`}
          className="block h-auto w-full"
          role="img"
          aria-label="Peta inflasi dunia (CPI YoY)"
          onMouseLeave={() => setHover(null)}
        >
          {WORLD_COUNTRIES.map((c) => {
            const row = byIso.get(c.id);
            const bucket = inflationBucket(row?.cpiYoY);
            const active = c.id === activeId;
            return (
              <path
                key={c.id}
                d={c.d}
                data-country={c.id}
                data-bucket={bucket.id}
                fill={bucket.color}
                stroke={active ? "var(--fg)" : "var(--panel)"}
                strokeWidth={active ? 1.2 : 0.4}
                className="cursor-pointer outline-none transition-[stroke-width]"
                onMouseEnter={() => setHover(c.id)}
                onClick={() => setSelected((s) => (s === c.id ? null : c.id))}
                {...(row
                  ? {
                      tabIndex: 0,
                      role: "button",
                      "aria-label": `${row.name}: CPI ${fmt(row.cpiYoY, 1, "%")}`,
                      onFocus: () => setHover(c.id),
                      onBlur: () => setHover(null),
                      onKeyDown: (e: React.KeyboardEvent) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected((s) => (s === c.id ? null : c.id));
                        }
                      },
                    }
                  : {})}
              >
                <title>{row ? `${row.name} · CPI ${fmt(row.cpiYoY, 1, "%")}` : `${c.name} · No Data`}</title>
              </path>
            );
          })}
        </svg>
        {activeShape && (
          <div className="pointer-events-none absolute right-2 top-2">
            <DetailCard row={byIso.get(activeShape.id) ?? null} name={activeShape.name} />
          </div>
        )}
        {!activeShape && (
          <p className="pointer-events-none absolute bottom-1 left-2 text-[10px] text-subtle">Arahkan atau klik negara untuk detail.</p>
        )}
      </div>

      <div className="border-t border-line">
        <div className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">Major economies telemetry</div>
        <div className="grid grid-cols-3 gap-px bg-line @3xl:grid-cols-6" data-testid="telemetry-strip">
          {telemetry.map((r) => (
            <div key={r.countryCode} className="bg-panel px-3 py-2">
              <div className="flex items-center justify-between">
                <span className="num text-xs font-semibold text-fg">{r.countryCode}</span>
                <span className="h-2 w-2 rounded-full" style={{ background: inflationBucket(r.cpiYoY).color }} />
              </div>
              <div className="num text-[11px] text-fg">CPI {fmt(r.cpiYoY, 1, "%")}</div>
              <div className="num text-[10px] text-muted">
                Rate {fmt(r.policyRate, 2, "%")} · GDP {fmtSigned(r.gdpYoY, 1, "%")}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
