"use client";

import { useMemo, useState } from "react";
import { MacroError, MacroLoading, Segmented, SourceBadge, fmt, fmtSigned } from "@/components/macro/ui";
import { Badge } from "@/components/ui/Badge";
import { IPO_STATUSES, type IpoStatus } from "@/data/macroTypes";
import { useMacro } from "@/hooks/useMacro";
import { cn } from "@/lib/cn";
import { trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

type Tab = "earnings" | "ipo";
type StatusFilter = "ALL" | IpoStatus;

const STATUS_TONE: Record<IpoStatus, "up" | "accent" | "neutral"> = { Priced: "up", Upcoming: "accent", Filed: "neutral" };

const dateLabel = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" }) : "TBA";

/** Earnings & IPO calendar; scope IDX/US hanya menampilkan pasarnya sendiri. */
export function EarningsIpoPanel({ section }: SectionProps) {
  const { data, loading, error } = useMacro();
  const [tab, setTab] = useState<Tab>("earnings");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const markets = useMemo(
    () => (section.markets?.length ? section.markets.filter((m): m is "US" | "IDX" => m === "US" || m === "IDX") : ["US", "IDX"]),
    [section.markets],
  );

  const earnings = useMemo(
    () => (data?.earnings ?? []).filter((e) => (markets as string[]).includes(e.market)).sort((a, b) => a.date.localeCompare(b.date)),
    [data, markets],
  );
  const ipos = useMemo(
    () =>
      (data?.ipos ?? [])
        .filter((i) => (markets as string[]).includes(i.market) && (status === "ALL" || i.status === status))
        .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999")),
    [data, markets, status],
  );

  if (error && !data) return <MacroError message={error} />;
  if (!data) return loading ? <MacroLoading rows={6} /> : null;

  return (
    <div data-testid="earnings-ipo">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Segmented
          label="Kalender"
          options={[
            { id: "earnings", label: "Earnings" },
            { id: "ipo", label: "IPO" },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === "ipo" && (
          <Segmented
            label="Status IPO"
            size="xs"
            options={[{ id: "ALL" as StatusFilter, label: "ALL" }, ...IPO_STATUSES.map((s) => ({ id: s as StatusFilter, label: s }))]}
            value={status}
            onChange={setStatus}
          />
        )}
        <div className="ml-auto">
          <SourceBadge source={tab === "ipo" ? data.sources.ipo : data.sources.earnings} />
        </div>
      </div>

      <div className="max-h-[340px] overflow-auto">
        {tab === "earnings" ? (
          <table className="w-full min-w-[520px] text-xs">
            <thead className="sticky top-0 bg-panel">
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                <th className="px-3 py-1.5 text-left font-medium">Date</th>
                <th className="px-3 py-1.5 text-left font-medium">Symbol</th>
                <th className="px-3 py-1.5 text-left font-medium">Period</th>
                <th className="px-3 py-1.5 text-right font-medium">EPS Est.</th>
                <th className="px-3 py-1.5 text-right font-medium">EPS Act.</th>
                <th className="px-3 py-1.5 text-right font-medium">Surprise</th>
              </tr>
            </thead>
            <tbody>
              {earnings.map((e) => (
                <tr key={`${e.market}:${e.symbol}:${e.date}`} className="border-b border-line/60 last:border-0 hover:bg-hover" data-earnings={e.symbol}>
                  <td className="num px-3 py-1.5 text-muted">
                    {dateLabel(e.date)} <span className="text-[10px] text-subtle">{e.session}</span>
                  </td>
                  <td className="px-3 py-1.5">
                    <span className="num font-semibold text-fg">{e.symbol}</span>
                    <span className="ml-1 text-[10px] text-subtle">{e.market}</span>
                    <div className="truncate text-[10px] text-subtle">{e.name}</div>
                  </td>
                  <td className="num px-3 py-1.5 text-muted">{e.period}</td>
                  <td className="num px-3 py-1.5 text-right text-fg">{fmt(e.epsEstimate, e.currency === "IDR" ? 0 : 2)}</td>
                  <td className="num px-3 py-1.5 text-right text-fg">{fmt(e.epsActual, e.currency === "IDR" ? 0 : 2)}</td>
                  <td className={cn("num px-3 py-1.5 text-right", trendClass(e.surprisePct ?? 0))}>
                    {e.epsActual === null ? <span className="text-subtle">Pending</span> : fmtSigned(e.surprisePct, 1, "%")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[520px] text-xs">
            <thead className="sticky top-0 bg-panel">
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                <th className="px-3 py-1.5 text-left font-medium">Date</th>
                <th className="px-3 py-1.5 text-left font-medium">Company</th>
                <th className="px-3 py-1.5 text-left font-medium">Exch.</th>
                <th className="px-3 py-1.5 text-right font-medium">Price</th>
                <th className="px-3 py-1.5 text-right font-medium">Shares (M)</th>
                <th className="px-3 py-1.5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {ipos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted">
                    Tidak ada IPO dengan status ini.
                  </td>
                </tr>
              )}
              {ipos.map((i) => {
                const d = i.currency === "IDR" ? 0 : 2;
                const price = i.priceFinal !== null ? fmt(i.priceFinal, d) : i.priceLow !== null ? `${fmt(i.priceLow, d)}–${fmt(i.priceHigh, d)}` : "—";
                return (
                  <tr key={i.symbol} className="border-b border-line/60 last:border-0 hover:bg-hover" data-ipo={i.symbol}>
                    <td className="num px-3 py-1.5 text-muted">{dateLabel(i.date)}</td>
                    <td className="px-3 py-1.5">
                      <span className="num font-semibold text-fg">{i.symbol}</span>
                      <div className="truncate text-[10px] text-subtle">
                        {i.name} · {i.sector}
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-muted">{i.exchange}</td>
                    <td className="num px-3 py-1.5 text-right text-fg">
                      {price} <span className="text-[10px] text-subtle">{i.currency}</span>
                    </td>
                    <td className="num px-3 py-1.5 text-right text-muted">{fmt(i.sharesOfferedM, 1)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Badge tone={STATUS_TONE[i.status]}>{i.status}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {(tab === "ipo" ? data.sources.ipo : data.sources.earnings) === "fallback" && (
        <p className="border-t border-line px-3 py-1.5 text-[10px] text-subtle">
          Data contoh: tanggal relatif minggu berjalan, angka EPS perkiraan, nama perusahaan IPO fiktif.
        </p>
      )}
    </div>
  );
}
