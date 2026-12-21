/**
 * Deteksi pola teknikal berbasis aturan OHLCV pada bar terakhir (data harian).
 * Urutan prioritas: HTF → VCP → 52W → Cup & Handle → Pullback EMA20 → Mean Reversion → fallback.
 */
import type { OhlcBar } from "@/data/types";
import { atr, bollinger, ema, rsi, sma } from "@/lib/ta/indicators";
import { lastValue, mean, median } from "./stats";

export type PatternCode =
  | "HIGH_TIGHT_FLAG"
  | "VCP_BREAKOUT"
  | "BREAKOUT_52W"
  | "CUP_HANDLE"
  | "PULLBACK_EMA20"
  | "MEAN_REVERSION"
  | "TREND_CONTINUATION"
  | "CONSOLIDATION";

export const PATTERN_LABEL: Record<PatternCode, string> = {
  HIGH_TIGHT_FLAG: "High Tight Flag",
  VCP_BREAKOUT: "VCP Breakout",
  BREAKOUT_52W: "52-Week High Breakout",
  CUP_HANDLE: "Cup & Handle",
  PULLBACK_EMA20: "Pullback ke EMA 20",
  MEAN_REVERSION: "Mean Reversion (oversold)",
  TREND_CONTINUATION: "Trend Continuation",
  CONSOLIDATION: "Consolidation",
};

export interface PatternResult {
  code: PatternCode;
  label: string;
  /** Penjelasan singkat aturan yang terpenuhi. */
  reason: string;
}

const maxOf = (xs: readonly number[]) => xs.reduce((m, x) => (x > m ? x : m), -Infinity);
const minOf = (xs: readonly number[]) => xs.reduce((m, x) => (x < m ? x : m), Infinity);
const highs = (bars: readonly OhlcBar[]) => bars.map((b) => b.high);
const lows = (bars: readonly OhlcBar[]) => bars.map((b) => b.low);
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Tiang naik ≥ 25% dalam 20–40 bar, lalu bendera 5–10 bar yang sempit (≤ 12%) dekat high. */
export function isHighTightFlag(bars: readonly OhlcBar[]): string | null {
  const n = bars.length;
  for (let flagLen = 5; flagLen <= 10; flagLen++) {
    const p = n - 1 - flagLen; // bar terakhir tiang
    for (let poleLen = 20; poleLen <= 40; poleLen++) {
      const start = p - poleLen;
      if (start < 0) break;
      const pole = bars.slice(start, p + 1);
      const poleLow = minOf(lows(pole.slice(0, 5)));
      const poleHigh = maxOf(highs(pole));
      const highIdx = pole.findIndex((b) => b.high === poleHigh);
      if (poleLow <= 0 || poleHigh / poleLow - 1 < 0.25 || highIdx < pole.length - 6) continue;
      const flag = bars.slice(p + 1);
      const fHigh = maxOf(highs(flag));
      const fLow = minOf(lows(flag));
      const close = bars[n - 1].close;
      if ((fHigh - fLow) / poleHigh <= 0.12 && fLow >= poleHigh * 0.85 && close >= poleHigh * 0.92) {
        return `tiang +${pct(poleHigh / poleLow - 1)} dalam ${poleLen} bar, bendera ${flagLen} bar (range ${pct((fHigh - fLow) / poleHigh)})`;
      }
    }
  }
  return null;
}

/** Volatilitas menyusut + harga dekat/menembus high 20 bar + rel vol > 1.2. */
export function isVcpBreakout(bars: readonly OhlcBar[]): string | null {
  const n = bars.length;
  if (n < 40) return null;
  const closes = bars.map((b) => b.close);
  const a = atr(bars, 14);
  const atrPct = a.map((v, i) => (v === null ? null : v / closes[i]));
  const now = lastValue(atrPct);
  const past = atrPct.slice(-60, -10).filter((v): v is number => v !== null);
  if (now === null || past.length < 10) return null;
  const contraction = now / median(past);
  const prevHigh20 = maxOf(highs(bars.slice(-21, -1)));
  const close = closes[n - 1];
  const avgVol = mean(bars.slice(-21, -1).map((b) => b.volume));
  const relVol = avgVol > 0 ? bars[n - 1].volume / avgVol : 0;
  if (contraction <= 0.8 && close >= prevHigh20 * 0.97 && relVol > 1.2) {
    return `ATR% ${pct(contraction)} dari median, close ${close >= prevHigh20 ? "menembus" : "mendekati"} high 20 bar, rel vol ${relVol.toFixed(2)}×`;
  }
  return null;
}

/** Close dalam 3% dari high 252 bar (atau seluruh histori bila lebih pendek). */
export function isBreakout52w(bars: readonly OhlcBar[]): string | null {
  if (bars.length < 60) return null;
  const hi = maxOf(highs(bars.slice(-252)));
  const close = bars[bars.length - 1].close;
  return close >= hi * 0.97 ? `close ${pct(close / hi - 1)} dari high ${Math.min(252, bars.length)} bar` : null;
}

/** Pullback 12–35% dari high kiri (60 bar), pulih ke dekat resisten, handle pendek & sempit. */
export function isCupHandle(bars: readonly OhlcBar[]): string | null {
  const n = bars.length;
  if (n < 60) return null;
  const win = bars.slice(-60);
  const left = win.slice(0, 30);
  const leftHigh = maxOf(highs(left));
  const leftIdx = left.findIndex((b) => b.high === leftHigh);
  const cup = win.slice(leftIdx + 1, -5);
  if (cup.length < 10) return null;
  const cupLow = minOf(lows(cup));
  const depth = 1 - cupLow / leftHigh;
  if (depth < 0.12 || depth > 0.35) return null;
  const recovered = maxOf(win.slice(-15).map((b) => b.close)) >= leftHigh * 0.9;
  const handle = win.slice(-7);
  const hRange = (maxOf(highs(handle)) - minOf(lows(handle))) / leftHigh;
  const close = bars[n - 1].close;
  if (recovered && hRange <= 0.08 && close >= leftHigh * 0.92 && close <= leftHigh * 1.03) {
    return `kedalaman cup ${pct(depth)}, handle 7 bar (range ${pct(hRange)})`;
  }
  return null;
}

/** Uptrend (close > SMA50, EMA20 > SMA50 naik) dengan low 3 bar terakhir menguji EMA 20. */
export function isPullbackEma20(bars: readonly OhlcBar[]): string | null {
  if (bars.length < 60) return null;
  const closes = bars.map((b) => b.close);
  const e20 = ema(closes, 20);
  const s50 = sma(closes, 50);
  const e = lastValue(e20);
  const s = lastValue(s50);
  const sPrev = lastValue(s50, 10);
  if (e === null || s === null || sPrev === null) return null;
  const close = closes[closes.length - 1];
  const touched = minOf(lows(bars.slice(-3))) <= e * 1.01;
  if (close > s && e > s && s > sPrev && touched && close >= e * 0.98) return `uptrend, low menguji EMA 20 (${e.toFixed(2)})`;
  return null;
}

/** RSI(14) < 32 dan close dekat/di bawah lower Bollinger Band. */
export function isMeanReversion(bars: readonly OhlcBar[]): string | null {
  if (bars.length < 21) return null;
  const closes = bars.map((b) => b.close);
  const r = lastValue(rsi(closes, 14));
  const lower = lastValue(bollinger(closes, 20, 2).lower);
  const close = closes[closes.length - 1];
  if (r !== null && lower !== null && r < 32 && close <= lower * 1.01) return `RSI ${r.toFixed(1)}, close di bawah/dekat lower BB`;
  return null;
}

/** Deteksi pola untuk bar terakhir. */
export function detectPattern(bars: readonly OhlcBar[]): PatternResult {
  const checks: [PatternCode, (b: readonly OhlcBar[]) => string | null][] = [
    ["HIGH_TIGHT_FLAG", isHighTightFlag],
    ["VCP_BREAKOUT", isVcpBreakout],
    ["BREAKOUT_52W", isBreakout52w],
    ["CUP_HANDLE", isCupHandle],
    ["PULLBACK_EMA20", isPullbackEma20],
    ["MEAN_REVERSION", isMeanReversion],
  ];
  for (const [code, fn] of checks) {
    const reason = fn(bars);
    if (reason) return { code, label: PATTERN_LABEL[code], reason };
  }
  const closes = bars.map((b) => b.close);
  const e = closes.length >= 20 ? lastValue(ema(closes, 20)) : null;
  const s = closes.length >= 50 ? lastValue(sma(closes, 50)) : null;
  const close = closes[closes.length - 1];
  if (e !== null && s !== null && close > s && e > s) {
    return { code: "TREND_CONTINUATION", label: PATTERN_LABEL.TREND_CONTINUATION, reason: "close & EMA 20 di atas SMA 50" };
  }
  return { code: "CONSOLIDATION", label: PATTERN_LABEL.CONSOLIDATION, reason: "tidak ada pola dominan" };
}
