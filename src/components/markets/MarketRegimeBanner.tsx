"use client";

import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useMarketRegime } from "@/hooks/useMarketRegime";
import type { MarketRegime } from "@/lib/quant/marketRegime";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";

export const REGIME_TONE: Record<MarketRegime, "up" | "warn" | "down"> = { NORMAL: "up", CAUTIOUS: "warn", BEARISH: "down", CRASH: "down" };

/** Banner ringkas Mode Pasar IHSG (data OHLC harian ^JKSE). */
export function MarketRegimeBanner() {
  const { result, loading } = useMarketRegime();
  return (
    <section
      data-testid="market-regime"
      data-regime={result?.regime ?? ""}
      aria-label="Mode Pasar IHSG"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs",
        result ? (result.regime === "NORMAL" ? "border-up/40 bg-up-soft/40" : result.regime === "CAUTIOUS" ? "border-warn/40" : "border-down/40 bg-down-soft/40") : "border-line bg-panel",
      )}
    >
      <Activity className="h-3.5 w-3.5 text-muted" />
      <span className="font-semibold uppercase tracking-wider text-fg">Mode Pasar IHSG</span>
      {result ? (
        <>
          <Badge tone={REGIME_TONE[result.regime]}>{result.regime}</Badge>
          <span className="text-fg">{result.guidance}</span>
          <span className="num ml-auto text-[11px] text-muted">
            Drawdown 60H {formatNumber(result.drawdown60Pct, 1)}% · Return 20H {result.return20Pct >= 0 ? "+" : "−"}
            {formatNumber(Math.abs(result.return20Pct), 1)}% · {result.close >= result.ema20 ? "di atas" : "di bawah"} EMA20 · {result.close >= result.ema50 ? "di atas" : "di bawah"} EMA50
          </span>
        </>
      ) : (
        <span className="text-muted">{loading ? "Menghitung dari OHLC harian IHSG…" : "Data IHSG live belum tersedia, mode pasar tidak ditampilkan."}</span>
      )}
    </section>
  );
}
