/**
 * 4 sub-skor (0–100) + skor komposit dari OHLCV harian.
 * Minimal 30 bar; idealnya ~250 bar (SMA 200, return 63 bar, median 60 bar).
 */
import type { OhlcBar, QuantGrade, QuantSubScores, TradeBias } from "@/data/types";
import { atr, bollinger, ema, macd, rsi, sma } from "@/lib/ta/indicators";
import { clamp, lastValue, mean, median, round } from "./stats";

export const MIN_SCORING_BARS = 30;

export const SCORE_WEIGHTS = { trend: 0.35, momentum: 0.3, volatility: 0.15, volume: 0.2 } as const;

/** Label UI tiap sub-skor (kunci `volume` = Liquidity / Flow). */
export const SUB_SCORE_LABEL: Record<keyof QuantSubScores, string> = {
  trend: "Trend",
  momentum: "Momentum",
  volatility: "Squeeze",
  volume: "Liquidity",
};

export interface ScoreResult {
  subScores: QuantSubScores;
  score: number;
  grade: QuantGrade;
  quartile: 1 | 2 | 3 | 4;
  bias: TradeBias;
  diagnostics: {
    close: number;
    ema20: number | null;
    sma50: number | null;
    sma200: number | null;
    sma50SlopePct: number | null;
    rsi14: number | null;
    macdHist: number | null;
    ret21Pct: number | null;
    ret63Pct: number | null;
    bbwRatio: number | null;
    atrPctRatio: number | null;
    relVol5v20: number | null;
    upVolumeShare: number | null;
  };
}

export function gradeFromScore(score: number): QuantGrade {
  if (score >= 90) return "A+";
  if (score >= 84) return "A";
  if (score >= 78) return "A-";
  if (score >= 72) return "B+";
  if (score >= 65) return "B";
  if (score >= 58) return "B-";
  if (score >= 50) return "C+";
  return "C";
}

/** Kuartil absolut skor (4 = teratas). */
export function quartileFromScore(score: number): 1 | 2 | 3 | 4 {
  if (score >= 75) return 4;
  if (score >= 60) return 3;
  if (score >= 45) return 2;
  return 1;
}

const pctChange = (a: number, b: number) => (b !== 0 ? (a / b - 1) * 100 : 0);

/* ---------------- Trend ---------------- */
function trendScore(closes: number[]) {
  const c = closes[closes.length - 1];
  const e20 = lastValue(ema(closes, 20));
  const s50 = closes.length >= 50 ? lastValue(sma(closes, 50)) : null;
  const s200 = closes.length >= 200 ? lastValue(sma(closes, 200)) : null;
  // Slope SMA 50 selama 10 bar (fallback: EMA 20 bila bar < 60).
  const slopeBase = closes.length >= 60 ? sma(closes, 50) : ema(closes, 20);
  const now = lastValue(slopeBase);
  const before = lastValue(slopeBase, 10);
  const slope = now !== null && before !== null ? pctChange(now, before) : null;

  let pts = 0;
  pts += e20 !== null ? (c > e20 ? 20 : 0) : 10;
  pts += s50 !== null ? (c > s50 ? 20 : 0) : 10;
  pts += s200 !== null ? (c > s200 ? 20 : 0) : 10;
  pts += e20 !== null && s50 !== null ? (e20 > s50 ? 20 : 0) : 10;
  pts += slope !== null ? clamp(10 + slope * 4, 0, 20) : 10;
  return { value: Math.round(clamp(pts, 0, 100)), e20, s50, s200, slope };
}

/* ---------------- Momentum / RS ---------------- */
function momentumScore(closes: number[]) {
  const r = lastValue(rsi(closes, 14));
  const m = macd(closes, 12, 26, 9);
  const h = lastValue(m.histogram);
  const hPrev = lastValue(m.histogram, 1);
  const n = closes.length;
  const c = closes[n - 1];
  const ret21 = n > 21 ? pctChange(c, closes[n - 22]) : null;
  const ret63 = n > 63 ? pctChange(c, closes[n - 64]) : n > 1 ? pctChange(c, closes[0]) : null;

  let rsiPts = 20;
  if (r !== null) {
    rsiPts = clamp(((r - 30) / 40) * 40, 0, 40);
    if (r > 75) rsiPts = clamp(40 - (r - 75) * 1.5, 0, 40); // jenuh beli dikurangi
  }
  const macdPts = h === null ? 10 : (h > 0 ? 10 : 0) + (hPrev !== null && h > hPrev ? 10 : 0);
  const r21Pts = ret21 === null ? 10 : clamp(10 + ret21, 0, 20);
  const r63Pts = ret63 === null ? 10 : clamp(10 + ret63 * 0.5, 0, 20);
  return { value: Math.round(clamp(rsiPts + macdPts + r21Pts + r63Pts, 0, 100)), rsi: r, hist: h, ret21, ret63 };
}

/* ---------------- Volatility / Squeeze ---------------- */
function squeezeScore(bars: readonly OhlcBar[], closes: number[]) {
  const bb = bollinger(closes, 20, 2);
  const bbw = bb.middle.map((m, i) => (m && bb.upper[i] !== null && bb.lower[i] !== null ? ((bb.upper[i] as number) - (bb.lower[i] as number)) / m : null));
  const a = atr(bars, 14);
  const atrPct = a.map((v, i) => (v === null || closes[i] === 0 ? null : v / closes[i]));
  const ratio = (s: (number | null)[]) => {
    const window = s.slice(-60).filter((v): v is number => v !== null);
    const now = lastValue(s);
    if (now === null || window.length < 5) return null;
    const med = median(window);
    return med > 0 ? now / med : null;
  };
  const rb = ratio(bbw);
  const ra = ratio(atrPct);
  const rs = [rb, ra].filter((v): v is number => v !== null);
  if (rs.length === 0) return { value: 50, rb, ra };
  // rasio 0.5 → 100 (squeeze rapat), 1.0 → 60, 1.75 → 0 (volatilitas melebar)
  return { value: Math.round(clamp(100 - (mean(rs) - 0.5) * 80, 0, 100)), rb, ra };
}

/* ---------------- Liquidity / Flow ---------------- */
function liquidityScore(bars: readonly OhlcBar[]) {
  const last20 = bars.slice(-20);
  const v20 = mean(last20.map((b) => b.volume));
  const v5 = mean(bars.slice(-5).map((b) => b.volume));
  if (v20 <= 0) return { value: 50, relVol: null, upShare: null };
  const relVol = v5 / v20;
  let up = 0;
  let down = 0;
  last20.forEach((b, i) => {
    const prev = i > 0 ? last20[i - 1].close : b.open;
    if (b.close > prev) up += b.volume;
    else if (b.close < prev) down += b.volume;
  });
  const upShare = up + down > 0 ? up / (up + down) : 0.5;
  const value = clamp(relVol / 2, 0, 1) * 50 + upShare * 50;
  return { value: Math.round(clamp(value, 0, 100)), relVol, upShare };
}

/** Hitung semua skor. `null` jika bar kurang dari 30. */
export function computeScores(bars: readonly OhlcBar[]): ScoreResult | null {
  if (bars.length < MIN_SCORING_BARS) return null;
  const closes = bars.map((b) => b.close);
  const t = trendScore(closes);
  const m = momentumScore(closes);
  const v = squeezeScore(bars, closes);
  const l = liquidityScore(bars);
  const subScores: QuantSubScores = { trend: t.value, momentum: m.value, volatility: v.value, volume: l.value };
  const score = Math.round(
    subScores.trend * SCORE_WEIGHTS.trend +
      subScores.momentum * SCORE_WEIGHTS.momentum +
      subScores.volatility * SCORE_WEIGHTS.volatility +
      subScores.volume * SCORE_WEIGHTS.volume,
  );
  // LONG bila rata-rata trend & momentum positif (≥ 50), selain itu SHORT.
  const bias: TradeBias = (subScores.trend + subScores.momentum) / 2 >= 50 ? "LONG" : "SHORT";
  const r = (x: number | null, d = 4) => (x === null ? null : round(x, d));
  return {
    subScores,
    score,
    grade: gradeFromScore(score),
    quartile: quartileFromScore(score),
    bias,
    diagnostics: {
      close: closes[closes.length - 1],
      ema20: r(t.e20),
      sma50: r(t.s50),
      sma200: r(t.s200),
      sma50SlopePct: r(t.slope, 3),
      rsi14: r(m.rsi, 2),
      macdHist: r(m.hist),
      ret21Pct: r(m.ret21, 2),
      ret63Pct: r(m.ret63, 2),
      bbwRatio: r(v.rb, 3),
      atrPctRatio: r(v.ra, 3),
      relVol5v20: r(l.relVol, 3),
      upVolumeShare: r(l.upShare, 3),
    },
  };
}
