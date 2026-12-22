"use client";

import { useState } from "react";
import { ChevronDown, Landmark, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { Asset } from "@/data/types";
import { useFundamentals } from "@/hooks/useFundamentals";
import { cn } from "@/lib/cn";
import { formatCompact, formatNumber } from "@/lib/format";
import type { FundamentalLabel } from "@/lib/market/fundamentals";

const LABEL_TONE: Record<FundamentalLabel, "up" | "warn" | "down" | "neutral"> = {
  MENARIK: "up",
  WAJAR: "warn",
  MAHAL: "down",
  "BELUM TERSEDIA": "neutral",
};

const dateOf = (sec: number) => new Date(sec * 1000).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const num = (v: number | null | undefined, d = 2, suffix = "") => (v === null || v === undefined ? "—" : `${formatNumber(v, d)}${suffix}`);

/** Snapshot fundamental + dividen & split 5 tahun (khusus saham IDX & US). */
export function FundamentalCard({ asset }: { asset: Pick<Asset, "market" | "symbol" | "currency" | "decimals"> }) {
  const eligible = asset.market === "IDX" || asset.market === "US";
  const { data, loading, error } = useFundamentals(asset.market, asset.symbol, eligible);
  const [open, setOpen] = useState(false);
  if (!eligible) return null;
  const f = data?.fundamentals ?? null;
  const ca = data?.corporateActions ?? null;
  const health = data?.health ?? null;
  const cur = ca?.currency ?? asset.currency;
  const amtDec = asset.market === "IDX" ? 0 : 2;

  return (
    <section className="space-y-2 rounded-md border border-line bg-panel-2 p-2.5" data-testid="fundamental-card">
      <div className="flex items-center gap-2">
        <Landmark className="h-3.5 w-3.5 text-accent" />
        <h4 className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Fundamental & Dividen</h4>
        {loading && !data && <Loader2 className="h-3 w-3 animate-spin text-subtle" aria-label="memuat" />}
        {health && (
          <span className="ml-auto" title={health.summary} data-testid="fundamental-label" data-label={health.label}>
            <Badge tone={LABEL_TONE[health.label]}>{health.label}</Badge>
          </span>
        )}
      </div>

      {!data && !loading && <p className="text-[11px] text-muted">{error ? "Data fundamental belum bisa dimuat." : "Data fundamental belum tersedia."}</p>}

      {data && (
        <>
          {f ? (
            <div className="grid grid-cols-4 gap-px overflow-hidden rounded-sm border border-line bg-line text-[11px]" data-testid="fundamental-ratios">
              {[
                ["PER", num(f.per, 1, "×")],
                ["PBV", num(f.pbv, 2, "×")],
                ["ROE", num(f.roePct, 1, "%")],
                ["DER", f.derPct === null ? "—" : `${formatNumber(f.derPct / 100, 2)}×`],
                ["Fwd PER", num(f.forwardPer, 1, "×")],
                ["Net margin", num(f.netMarginPct, 1, "%")],
                ["EPS", num(f.eps, 2)],
                ["Mkt cap", f.marketCap === null ? "—" : formatCompact(f.marketCap)],
              ].map(([k, v]) => (
                <div key={k} className="bg-panel px-1.5 py-1">
                  <div className="text-[9px] text-subtle">{k}</div>
                  <div className="num font-semibold text-fg">{v}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted" data-testid="fundamental-unavailable">
              Rasio PER/PBV/ROE/DER belum tersedia dari sumber (ditampilkan apa adanya, tanpa angka perkiraan).
            </p>
          )}

          {health && health.flags.length > 0 && (
            <div className="flex flex-wrap gap-1" data-testid="fundamental-flags">
              {health.flags.map((fl) => (
                <Badge key={fl.text} tone={fl.tone}>
                  {fl.text}
                </Badge>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 text-[11px]" data-testid="dividend-summary">
            <div>
              <div className="text-[9px] text-subtle">Yield TTM</div>
              <div className="num font-semibold text-fg">{num(ca?.dividendYieldPct, 2, "%")}</div>
            </div>
            <div>
              <div className="text-[9px] text-subtle">Dividen TTM</div>
              <div className="num font-semibold text-fg">{ca?.ttmDividend === null || ca?.ttmDividend === undefined ? "—" : `${formatNumber(ca.ttmDividend, amtDec)} ${cur ?? ""}`}</div>
            </div>
            <div>
              <div className="text-[9px] text-subtle">Frekuensi</div>
              <div className="num font-semibold text-fg">{ca && ca.frequencyPerYear > 0 ? `${ca.frequencyPerYear}×/thn` : "—"}</div>
            </div>
            <div>
              <div className="text-[9px] text-subtle">Ex-date terakhir</div>
              <div className="num font-semibold text-fg">{ca?.lastExDate ? dateOf(ca.lastExDate) : "—"}</div>
            </div>
            <div className="col-span-2">
              <div className="text-[9px] text-subtle">Rata-rata perubahan saat ex-date</div>
              <div className={cn("num font-semibold", (ca?.avgExDateDropPct ?? 0) < 0 ? "text-down" : "text-fg")}>{ca?.avgExDateDropPct === null || !ca ? "—" : `${ca.avgExDateDropPct > 0 ? "+" : ""}${formatNumber(ca.avgExDateDropPct, 2)}%`}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            data-testid="dividend-toggle"
            className="flex w-full items-center justify-between rounded-sm border border-line px-2 py-1 text-[11px] text-muted hover:bg-hover hover:text-fg"
          >
            Riwayat dividen & split 5 tahun ({ca?.dividends.length ?? 0} dividen · {ca?.splits.length ?? 0} split)
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </button>
          {open && (
            <div className="scrollbar-thin max-h-56 overflow-y-auto" data-testid="dividend-history">
              {ca && ca.dividends.length === 0 && ca.splits.length === 0 ? (
                <p className="px-1 py-1 text-[11px] text-muted">Tidak ada dividen atau stock split dalam 5 tahun data.</p>
              ) : (
                <table className="num w-full text-[11px]">
                  <thead className="text-[9px] text-subtle">
                    <tr>
                      <th className="py-0.5 text-left font-medium">Ex-date</th>
                      <th className="py-0.5 text-right font-medium">Nominal</th>
                      <th className="py-0.5 text-right font-medium">Yield</th>
                      <th className="py-0.5 text-right font-medium">Ex-date Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ca?.dividends.map((d) => (
                      <tr key={`d${d.exDate}`} className="border-t border-line" data-testid="dividend-row">
                        <td className="py-0.5 text-fg">{dateOf(d.exDate)}</td>
                        <td className="py-0.5 text-right text-fg">{formatNumber(d.amount, amtDec === 0 && d.amount % 1 !== 0 ? 2 : amtDec)}</td>
                        <td className="py-0.5 text-right text-muted">{num(d.yieldPct, 2, "%")}</td>
                        <td className={cn("py-0.5 text-right", (d.exDateDropPct ?? 0) < 0 ? "text-down" : "text-muted")}>{num(d.exDateDropPct, 2, "%")}</td>
                      </tr>
                    ))}
                    {ca?.splits.map((s) => (
                      <tr key={`s${s.date}`} className="border-t border-line" data-testid="split-row">
                        <td className="py-0.5 text-fg">{dateOf(s.date)}</td>
                        <td className="py-0.5 text-right text-accent" colSpan={3}>
                          Stock split {s.ratio}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <p className="text-[9px] text-subtle">Sumber: Yahoo Finance{data.sources.quoteSummary !== "ok" ? " (rasio tidak tersedia)" : ""}. Edukatif, bukan rekomendasi investasi.</p>
        </>
      )}
    </section>
  );
}
