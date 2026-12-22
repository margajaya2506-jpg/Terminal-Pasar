"use client";

import { useMemo } from "react";
import { evaluateMarketRegime, type MarketRegimeResult } from "@/lib/quant/marketRegime";
import { useOhlc } from "./useOhlc";

/** Kunci registry IHSG (`^JKSE` di Yahoo). */
export const IHSG_MARKET = "INDEX";
export const IHSG_SYMBOL = "COMPOSITE";

/**
 * Mode pasar IHSG dari OHLC harian 1Y (cache client 60 detik, dipakai bersama banner Markets, panel aset, dan Supercharts).
 * Hanya dari data live: bila provider gagal (data cadangan), `result` = null agar mode pasar tidak dikarang.
 */
export function useMarketRegime(enabled = true): { result: MarketRegimeResult | null; loading: boolean; live: boolean } {
  const { data, loading } = useOhlc(IHSG_MARKET, IHSG_SYMBOL, "1D", "1Y", enabled);
  const live = data?.status === "live";
  const result = useMemo(() => (live && data ? evaluateMarketRegime(data.bars) : null), [live, data]);
  return { result, loading, live };
}
