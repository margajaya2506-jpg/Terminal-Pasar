/**
 * Triple-Barrier: level transaksi berbasis ATR, simulasi historis (barrier vertikal 20 bar),
 * probabilitas menang terkalibrasi, dan backtest horizon tetap.
 */
import type { BacktestHorizon, BacktestHorizonId, MarketCode, OhlcBar, TradeBias } from "@/data/types";
import { atr } from "@/lib/ta/indicators";
import { clamp, round } from "./stats";
import { idxTickSize, roundToTick } from "./ticks";

export const TP_ATR = 2.5;
export const SL_ATR = 1.25;
export const VERTICAL_BARRIER = 20;
export const ATR_PERIOD = 14;
export const ML_PROB_MIN = 0.2;
export const ML_PROB_MAX = 0.82;
/** Prior breakeven untuk R:R 2 → p = 1 / (1 + 2) ≈ 0.333; kekuatan prior = 20 sampel. */
export const PRIOR_RATE = SL_ATR / (SL_ATR + TP_ATR);
export const PRIOR_WEIGHT = 20;

export const HORIZON_BARS: Record<BacktestHorizonId, number> = { "1W": 5, "1M": 21, "3M": 63, "6M": 126 };

export interface TradeLevels {
  entry: number;
  stopLoss: number;
  target1: number;
}

/** Level dari close terakhir & ATR. IDX dibulatkan ke fraksi BEI (SL/TP minimal 1 tick dari entry). */
export function computeLevels(
  bias: TradeBias,
  lastClose: number,
  atrValue: number,
  market: MarketCode,
  decimals: number,
): TradeLevels {
  const dir = bias === "LONG" ? 1 : -1;
  const entry = roundToTick(lastClose, market, decimals);
  let target1 = roundToTick(entry + dir * TP_ATR * atrValue, market, decimals);
  let stopLoss = roundToTick(entry - dir * SL_ATR * atrValue, market, decimals);
  // ATR sangat kecil: jaga SL/TP minimal 1 tick dari entry.
  const tick = market === "IDX" ? idxTickSize(entry) : 10 ** -decimals;
  if (target1 === entry) target1 = round(entry + dir * tick, Math.max(decimals, 0) + 2);
  if (stopLoss === entry) stopLoss = round(entry - dir * tick, Math.max(decimals, 0) + 2);
  return { entry, stopLoss, target1 };
}

export type BarrierOutcome = "win" | "loss" | "timeout";

export interface BarrierStats {
  samples: number;
  wins: number;
  losses: number;
  timeouts: number;
  /** wins / samples (0 bila tidak ada sampel). */
  baseRate: number;
}

/**
 * Untuk setiap bar historis i (dengan ATR tersedia): apakah dalam `horizon` bar ke depan harga lebih dulu
 * menyentuh +TP×ATR (win) atau −SL×ATR (loss). Jika keduanya di bar yang sama → loss (konservatif).
 * Jendela yang belum lengkap & belum menyentuh barrier tidak dihitung.
 */
export function simulateBarriers(
  bars: readonly OhlcBar[],
  bias: TradeBias,
  opts: { tp?: number; sl?: number; horizon?: number; atrPeriod?: number } = {},
): BarrierStats {
  const tp = opts.tp ?? TP_ATR;
  const sl = opts.sl ?? SL_ATR;
  const horizon = opts.horizon ?? VERTICAL_BARRIER;
  const a = atr(bars, opts.atrPeriod ?? ATR_PERIOD);
  let wins = 0;
  let losses = 0;
  let timeouts = 0;
  for (let i = 0; i < bars.length - 1; i++) {
    const av = a[i];
    if (av === null || av <= 0) continue;
    const entry = bars[i].close;
    const up = bias === "LONG" ? entry + tp * av : entry + sl * av;
    const down = bias === "LONG" ? entry - sl * av : entry - tp * av;
    let outcome: BarrierOutcome | null = null;
    const end = Math.min(i + horizon, bars.length - 1);
    for (let j = i + 1; j <= end; j++) {
      const hitUp = bars[j].high >= up;
      const hitDown = bars[j].low <= down;
      if (hitUp || hitDown) {
        if (bias === "LONG") outcome = hitDown ? "loss" : "win";
        else outcome = hitUp ? "loss" : "win";
        break;
      }
    }
    if (outcome === null) {
      if (i + horizon > bars.length - 1) continue; // jendela belum lengkap
      outcome = "timeout";
    }
    if (outcome === "win") wins++;
    else if (outcome === "loss") losses++;
    else timeouts++;
  }
  const samples = wins + losses + timeouts;
  return { samples, wins, losses, timeouts, baseRate: samples > 0 ? wins / samples : 0 };
}

/**
 * Probabilitas menang terkalibrasi:
 * 1) shrinkage Bayesian base rate ke prior breakeven (20 sampel), lalu
 * 2) penyesuaian regime dari skor komposit (±0.125 untuk skor 0/100), dibatasi 0.20–0.82.
 */
export function calibrateWinProb(stats: BarrierStats, compositeScore: number) {
  const shrunk = (stats.wins + PRIOR_RATE * PRIOR_WEIGHT) / (stats.samples + PRIOR_WEIGHT);
  const regime = ((compositeScore - 50) / 50) * 0.125;
  return clamp(shrunk + regime, ML_PROB_MIN, ML_PROB_MAX);
}

export function expectedR(winProb: number, riskReward: number) {
  return winProb * riskReward - (1 - winProb);
}

export function riskRewardOf(levels: TradeLevels) {
  const risk = Math.abs(levels.entry - levels.stopLoss);
  return risk > 0 ? Math.abs(levels.target1 - levels.entry) / risk : 0;
}

/**
 * Backtest horizon tetap (1W=5, 1M=21, 3M=63, 6M=126 bar) dari setiap bar historis:
 * - winRate: porsi return arah bias > 0 di akhir horizon
 * - avgReturnPct: rata-rata return arah bias (%)
 * - maxDrawdownPct: rata-rata drawdown terdalam (adverse excursion) per sampel selama horizon (%)
 */
export function backtestHorizons(bars: readonly OhlcBar[], bias: TradeBias): BacktestHorizon[] {
  const dir = bias === "LONG" ? 1 : -1;
  return (Object.keys(HORIZON_BARS) as BacktestHorizonId[]).map((horizon) => {
    const h = HORIZON_BARS[horizon];
    let samples = 0;
    let wins = 0;
    let sumRet = 0;
    let sumDd = 0;
    for (let i = 0; i + h < bars.length; i++) {
      const entry = bars[i].close;
      if (entry <= 0) continue;
      const ret = dir * (bars[i + h].close / entry - 1);
      let worst = 0;
      for (let j = i + 1; j <= i + h; j++) {
        const adverse = dir > 0 ? bars[j].low / entry - 1 : -(bars[j].high / entry - 1);
        if (adverse < worst) worst = adverse;
      }
      samples++;
      if (ret > 0) wins++;
      sumRet += ret;
      sumDd += worst;
    }
    return {
      horizon,
      winRate: samples ? round(wins / samples, 4) : 0,
      avgReturnPct: samples ? round((sumRet / samples) * 100, 2) : 0,
      maxDrawdownPct: samples ? round((sumDd / samples) * 100, 2) : 0,
      samples,
    };
  });
}

/** ATR terakhir (null bila bar < periode). */
export function lastAtr(bars: readonly OhlcBar[], period = ATR_PERIOD) {
  const a = atr(bars, period);
  return a[a.length - 1] ?? null;
}
