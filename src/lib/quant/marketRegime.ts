/** Mode pasar dari OHLCV indeks (mis. IHSG `^JKSE`): NORMAL / CAUTIOUS / BEARISH / CRASH. Pure TypeScript. */
import type { OhlcBar } from "@/data/types";
import { ema } from "@/lib/ta/indicators";

export type MarketRegime = "NORMAL" | "CAUTIOUS" | "BEARISH" | "CRASH";

export const REGIME_GUIDANCE: Record<MarketRegime, string> = {
  NORMAL: "Pasar kondusif: setup sesuai aturan boleh dijalankan dengan risiko normal.",
  CAUTIOUS: "Pasar mulai melemah: kecilkan ukuran posisi dan disiplin cut loss.",
  BEARISH: "Tren pasar turun: utamakan menunggu, hanya setup paling kuat dengan risiko kecil.",
  CRASH: "Pasar jatuh tajam: hindari posisi baru sampai pasar stabil.",
};

export const MIN_REGIME_BARS = 50;

export interface MarketRegimeResult {
  regime: MarketRegime;
  close: number;
  ema20: number;
  ema50: number;
  return20Pct: number;
  return5Pct: number;
  /** Penurunan dari high 60 bar, % (≥ 0). */
  drawdown60Pct: number;
  guidance: string;
  reasons: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const pctFmt = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1).replace(".", ",")}%`;

/** `null` bila bar < 50 (EMA50 butuh 50 bar). */
export function evaluateMarketRegime(bars: readonly OhlcBar[]): MarketRegimeResult | null {
  if (bars.length < MIN_REGIME_BARS) return null;
  const closes = bars.map((b) => b.close);
  const e20 = ema(closes, 20).at(-1);
  const e50 = ema(closes, 50).at(-1);
  if (e20 == null || e50 == null) return null;
  const close = closes[closes.length - 1];
  const back = (n: number) => closes[Math.max(0, closes.length - 1 - n)];
  const return20Pct = ((close - back(20)) / back(20)) * 100;
  const return5Pct = ((close - back(5)) / back(5)) * 100;
  const high60 = Math.max(...bars.slice(-60).map((b) => b.high));
  const drawdown60Pct = high60 > 0 ? Math.max(0, ((high60 - close) / high60) * 100) : 0;

  let regime: MarketRegime;
  const reasons: string[] = [];
  if (drawdown60Pct > 14 || return5Pct < -7) {
    regime = "CRASH";
    reasons.push(drawdown60Pct > 14 ? `Turun ${drawdown60Pct.toFixed(1).replace(".", ",")}% dari high 60 hari.` : `Turun ${pctFmt(return5Pct)} dalam 5 hari.`);
  } else if ((close < e50 && e20 < e50) || drawdown60Pct >= 8) {
    regime = "BEARISH";
    reasons.push(close < e50 && e20 < e50 ? "Close di bawah EMA50 dan EMA20 di bawah EMA50." : `Drawdown ${drawdown60Pct.toFixed(1).replace(".", ",")}% dari high 60 hari.`);
  } else if (close < e20 || close < e50 || drawdown60Pct >= 4) {
    regime = "CAUTIOUS";
    reasons.push(close < e20 ? "Close di bawah EMA20." : close < e50 ? "Close di bawah EMA50." : `Drawdown ${drawdown60Pct.toFixed(1).replace(".", ",")}% dari high 60 hari.`);
  } else {
    regime = "NORMAL";
    reasons.push("Close di atas EMA20 & EMA50, drawdown ringan.");
  }
  reasons.push(`Return 20 hari ${pctFmt(return20Pct)}.`);
  return { regime, close, ema20: r2(e20), ema50: r2(e50), return20Pct: r2(return20Pct), return5Pct: r2(return5Pct), drawdown60Pct: r2(drawdown60Pct), guidance: REGIME_GUIDANCE[regime], reasons };
}
