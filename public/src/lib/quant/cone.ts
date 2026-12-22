/**
 * Probability cone 20 langkah dari bar terakhir (model log-normal):
 * sigma = volatilitas log-return terealisasi, drift = rata-rata log-return yang diredam 50%.
 */
import type { OhlcBar } from "@/data/types";
import { clamp, mean, round, stdev } from "./stats";

export const CONE_STEPS = 20;
export const CONE_LOOKBACK = { min: 60, max: 120 };
export const DRIFT_DAMPING = 0.5;
/** Batas drift tahunan setelah diredam (±30%). */
export const MAX_ANNUAL_DRIFT = 0.3;
const Z = { p84: 1, p95: 1.645 } as const;

export interface ConePoint {
  /** Unix detik. t = waktu bar terakhir + k × step. */
  time: number;
  step: number;
  p05: number;
  p16: number;
  p50: number;
  p84: number;
  p95: number;
}

export interface ConeResult {
  points: ConePoint[];
  /** Sigma log-return per bar. */
  sigma: number;
  /** Drift tahunan setelah diredam (log). */
  driftAnnual: number;
  lookback: number;
  stepSeconds: number;
  /** Rentang % pada langkah ke-20. */
  summary: { up1s: number; down1s: number; up2s: number; down2s: number; median: number };
}

/** Jarak antar bar (median selisih waktu 20 bar terakhir). */
export function inferStepSeconds(bars: readonly OhlcBar[]) {
  const diffs = bars.slice(-21).map((b, i, arr) => (i === 0 ? null : b.time - arr[i - 1].time)).filter((d): d is number => d !== null && d > 0);
  if (diffs.length === 0) return 86_400;
  const s = [...diffs].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/** Jumlah bar per tahun: harian 252, mingguan 52, intraday ≈ 252 × 6,5 jam. */
export function periodsPerYearFor(stepSeconds: number) {
  if (stepSeconds >= 6 * 86_400) return 52 * (604_800 / stepSeconds);
  if (stepSeconds >= 86_400) return 252;
  return (252 * 6.5 * 3600) / stepSeconds;
}

/** `null` bila bar kurang dari 21 (butuh ≥ 20 return). */
export function computeCone(
  bars: readonly OhlcBar[],
  opts: { steps?: number; stepSeconds?: number; periodsPerYear?: number } = {},
): ConeResult | null {
  if (bars.length < 21) return null;
  const steps = opts.steps ?? CONE_STEPS;
  // Pakai hingga 120 return terakhir (minimal 20; ideal ≥ 60).
  const lookback = Math.min(CONE_LOOKBACK.max, bars.length - 1);
  const window = bars.slice(-(lookback + 1));
  const rets: number[] = [];
  for (let i = 1; i < window.length; i++) {
    if (window[i - 1].close > 0 && window[i].close > 0) rets.push(Math.log(window[i].close / window[i - 1].close));
  }
  if (rets.length < 20) return null;
  const stepSeconds = opts.stepSeconds ?? inferStepSeconds(bars);
  const periodsPerYear = opts.periodsPerYear ?? periodsPerYearFor(stepSeconds);
  const sigma = stdev(rets);
  const driftAnnual = clamp(mean(rets) * periodsPerYear * DRIFT_DAMPING, -MAX_ANNUAL_DRIFT, MAX_ANNUAL_DRIFT);
  const mu = driftAnnual / periodsPerYear;
  const last = bars[bars.length - 1];
  const points: ConePoint[] = [];
  for (let k = 1; k <= steps; k++) {
    const m = mu * k;
    const sd = sigma * Math.sqrt(k);
    points.push({
      time: last.time + k * stepSeconds,
      step: k,
      p05: last.close * Math.exp(m - Z.p95 * sd),
      p16: last.close * Math.exp(m - Z.p84 * sd),
      p50: last.close * Math.exp(m),
      p84: last.close * Math.exp(m + Z.p84 * sd),
      p95: last.close * Math.exp(m + Z.p95 * sd),
    });
  }
  const end = points[points.length - 1];
  const p = (v: number) => round((v / last.close - 1) * 100, 2);
  return {
    points,
    sigma,
    driftAnnual,
    lookback: rets.length,
    stepSeconds,
    summary: { up1s: p(end.p84), down1s: p(end.p16), up2s: p(end.p95), down2s: p(end.p05), median: p(end.p50) },
  };
}
