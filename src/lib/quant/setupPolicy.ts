/**
 * Aturan tampilan Auto Setup yang dipakai Supercharts dan Bar Replay. Pure TypeScript.
 */
import type { MarketCode, OhlcBar } from "@/data/types";
import type { AdaptiveSetup, SetupBiasOverride } from "./adaptiveSetup";

/** Keterangan HUD saat bias otomatis SHORT di saham BEI (LONG-only). */
export const LONG_ONLY_WAIT_TEXT = "Downtrend · Tunggu Reversal (BEI LONG-only)";

/**
 * `true` = rencana SHORT di saham BEI yang tidak dipilih manual oleh pengguna, sehingga kotak posisi
 * dan garis SL/TP tidak digambar (tidak bisa dieksekusi di pasar reguler BEI).
 */
export function isLongOnlyWait(market: MarketCode | string, setup: Pick<AdaptiveSetup, "bias"> | null | undefined, biasOverride: SetupBiasOverride | string | null | undefined): boolean {
  return market === "IDX" && setup?.bias === "SHORT" && biasOverride !== "SHORT";
}

/** Bar yang dihitung untuk progres rencana terkunci di Bar Replay: semua bar historis setelah candle acuan. */
export function replayProgressBars(bars: readonly OhlcBar[], lock: Pick<AdaptiveSetup, "anchorTime">): OhlcBar[] {
  return bars.filter((b) => b.time > lock.anchorTime);
}

/** Persentase SL dan TP1 dari harga entry Auto Setup LONG, untuk form order virtual Bar Replay. */
export function setupToOrderPct(setup: Pick<AdaptiveSetup, "bias" | "entry" | "stopLoss" | "target1"> | null | undefined): { slPct: number; tpPct: number } | null {
  if (!setup || setup.bias !== "LONG" || !(setup.entry > 0)) return null;
  const sl = ((setup.entry - setup.stopLoss) / setup.entry) * 100;
  const tp = ((setup.target1 - setup.entry) / setup.entry) * 100;
  if (!(sl > 0) || !(tp > 0)) return null;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { slPct: r2(sl), tpPct: r2(tp) };
}
