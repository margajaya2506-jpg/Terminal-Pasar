"use client";

import { useMemo, useState } from "react";
import { MacroError, MacroLoading, Segmented, SourceBadge, fmt, fmtSigned } from "@/components/macro/ui";
import { Badge } from "@/components/ui/Badge";
import { CALENDAR_COUNTRIES, EVENT_IMPACTS, type CalendarWeek, type EconomicEvent, type Verdict } from "@/data/macroTypes";
import { useMacro } from "@/hooks/useMacro";
import { cn } from "@/lib/cn";
import { consensusKpis, filterEvents, INLINE_TOLERANCE_PCT, WIDE_TOLERANCE_PCT, type CountryFilter, type ImpactFilter } from "@/lib/macro/calendar";
import type { SectionProps } from "./types";

const WEEKS: { id: CalendarWeek; label: string }[] = [
  { id: "lastWeek", label: "Last Week" },
  { id: "thisWeek", label: "This Week" },
  { id: "nextWeek", label: "Next Week" },
];

const VERDICT_TONE: Record<Verdict, "up" | "down" | "neutral" | "accent"> = { BEAT: "up", MISS: "down", INLINE: "accent", PENDING: "neutral" };
const IMPACT_CLASS = { HIGH: "text-down", MEDIUM: "text-warn", LOW: "text-subtle" } as const;

const value = (e: EconomicEvent, v: number | null) => {
  if (v === null) return "—";
  const d = Math.abs(v) >= 100 || e.unit === "K" ? (Number.isInteger(v) ? 0 : 1) : 2;
  return `${fmt(v, d)}${e.unit}`;
};

function Kpi({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="bg-panel px-3 py-2" title={hint}>
      <div className="text-[10px] uppercase tracking-wider text-subtle">{label}</div>
      <div className="num mt-0.5 text-base font-semibold text-fg">{children}</div>
    </div>
  );
}

/** Economic calendar dengan KPI Consensus Accuracy yang dihitung dari event terfilter. */
export function EconomicCalendarPanel(_props: SectionProps) {
  const { data, loading, error } = useMacro();
  const [week, setWeek] = useState<CalendarWeek>("thisWeek");
  const [country, setCountry] = useState<CountryFilter>("ALL");
  const [impact, setImpact] = useState<ImpactFilter>("ALL");

  const events = useMemo(() => (data ? filterEvents(data.economicCalendar[week], country, impact) : []), [data, week, country, impact]);
  const kpi = useMemo(() => consensusKpis(events), [events]);

  if (error && !data) return <MacroError message={error} />;
  if (!data) return loading ? <MacroLoading rows={8} /> : null;

  const pct = (v: number | null) => (v === null ? "—" : `${fmt(v, 1)}%`);

  return (
    <div data-testid="economic-calendar">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Segmented label="Minggu" options={WEEKS} value={week} onChange={setWeek} />
        <label className="flex items-center gap-1 text-[11px] text-muted">
          <span className="sr-only">Negara</span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value as CountryFilter)}
            aria-label="Filter negara"
            className="h-7 rounded-md border border-line bg-panel-2 px-1.5 text-[11px] text-fg outline-none focus:border-accent"
          >
            <option value="ALL">All Countries</option>
            {CALENDAR_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <select
          value={impact}
          onChange={(e) => setImpact(e.target.value as ImpactFilter)}
          aria-label="Filter dampak"
          className="h-7 rounded-md border border-line bg-panel-2 px-1.5 text-[11px] text-fg outline-none focus:border-accent"
        >
          <option value="ALL">All Impact</option>
          {EVENT_IMPACTS.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
        <div className="ml-auto">
          <SourceBadge source={data.sources.economicCalendar} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line @3xl:grid-cols-4" data-testid="consensus-kpis">
        <Kpi label={`Consensus Inline Accuracy (±${INLINE_TOLERANCE_PCT}%)`} hint="Porsi event rilis dengan |surprise| ≤ 3%">
          {pct(kpi.inlineAccuracyPct)}
        </Kpi>
        <Kpi label={`Within ±${WIDE_TOLERANCE_PCT}% Tolerance`} hint="Porsi event rilis dengan |surprise| ≤ 10%">
          {pct(kpi.within10Pct)}
        </Kpi>
        <Kpi label="Beat / Inline / Miss">
          <span className="text-up">{kpi.beat}</span>
          <span className="text-subtle"> / </span>
          <span className="text-accent">{kpi.inline}</span>
          <span className="text-subtle"> / </span>
          <span className="text-down">{kpi.miss}</span>
        </Kpi>
        <Kpi label="Avg |Surprise|">{pct(kpi.avgAbsSurprisePct)}</Kpi>
      </div>
      <p className="px-3 py-1 text-[10px] text-subtle">
        Dihitung dari {kpi.scored} event yang sudah rilis ({kpi.measured} dengan surprise terukur) pada filter ini.
      </p>

      <div className="max-h-[420px] overflow-auto">
        <table className="w-full min-w-[760px] text-xs">
          <thead className="sticky top-0 bg-panel">
            <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
              <th className="px-3 py-1.5 text-left font-medium">UTC Time</th>
              <th className="px-3 py-1.5 text-left font-medium">Country</th>
              <th className="px-3 py-1.5 text-left font-medium">Event</th>
              <th className="px-3 py-1.5 text-left font-medium">Impact</th>
              <th className="px-3 py-1.5 text-right font-medium">Previous</th>
              <th className="px-3 py-1.5 text-right font-medium">Consensus</th>
              <th className="px-3 py-1.5 text-right font-medium">Actual</th>
              <th className="px-3 py-1.5 text-right font-medium">Surprise %</th>
              <th className="px-3 py-1.5 text-right font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-muted">
                  Tidak ada event untuk filter ini.
                </td>
              </tr>
            )}
            {events.map((e) => {
              const t = new Date(e.utcTime);
              return (
                <tr key={e.id} className="border-b border-line/60 last:border-0 hover:bg-hover" data-event={e.id}>
                  <td className="num whitespace-nowrap px-3 py-1.5 text-muted">
                    {t.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}{" "}
                    <span className="text-fg">{t.toISOString().slice(11, 16)}</span>
                  </td>
                  <td className="num px-3 py-1.5 font-semibold text-fg">{e.country}</td>
                  <td className="px-3 py-1.5 text-fg">{e.event}</td>
                  <td className={cn("px-3 py-1.5 text-[10px] font-semibold", IMPACT_CLASS[e.impact])}>{e.impact}</td>
                  <td className="num px-3 py-1.5 text-right text-muted">{value(e, e.previous)}</td>
                  <td className="num px-3 py-1.5 text-right text-fg">{value(e, e.consensus)}</td>
                  <td className="num px-3 py-1.5 text-right font-semibold text-fg">{value(e, e.actual)}</td>
                  <td className="num px-3 py-1.5 text-right text-muted">{fmtSigned(e.surprisePct, 1, "%")}</td>
                  <td className="px-3 py-1.5 text-right">
                    <Badge tone={VERDICT_TONE[e.verdict]}>{e.verdict}</Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-3 py-1.5 text-[10px] text-subtle">
        INLINE bila |surprise| ≤ 3%. BEAT/MISS = actual di atas/di bawah consensus (dibalik untuk pengangguran & klaim).
        {data.sources.economicCalendar === "fallback" && " Data contoh dengan jadwal relatif minggu berjalan."}
      </p>
    </div>
  );
}
