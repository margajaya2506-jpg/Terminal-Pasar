/**
 * Delapan strategi backtest. Semua sinyal hanya memakai data s.d. close bar `i`;
 * engine mengeksekusinya di open bar `i + 1` (tanpa look-ahead).
 */
import type { OhlcBar } from "@/data/types";
import { atr, dssBressert, ema, macd, rsi, sma } from "@/lib/ta/indicators";
import { isNearMoonPhase } from "@/lib/quant/lunarCycle";
import type { PreparedStrategy, StrategyId } from "./types";

export interface StrategyDef {
  id: StrategyId;
  label: string;
  description: string;
  prepare: (bars: readonly OhlcBar[]) => PreparedStrategy;
}

const v = (s: readonly (number | null)[], i: number) => (i >= 0 && i < s.length ? s[i] : null);

/** Parameter triple-barrier (sama dengan Quant Engine Fase 5). */
export const TB_TP_ATR = 2.5;
export const TB_SL_ATR = 1.25;
export const TB_MAX_BARS = 20;
export const DONCHIAN_ENTRY = 20;
export const DONCHIAN_EXIT = 10;
export const RSI_ENTRY = 30;
export const RSI_EXIT = 65;

/** Parameter IDX Pullback & Akumulasi. */
export const PB_WARMUP = 50;
export const PB_RSI_DIP = 45;
export const PB_RSI_EXIT = 72;
export const PB_SL_ATR = 1.75;
export const PB_TP_ATR = 3.0;
export const PB_MAX_BARS = 25;
export const PB_CMF_PERIOD = 20;
export const PB_EMA_TOLERANCE = 0.985;

/** Parameter Cycle DSS Bressert. */
export const CD_WARMUP = 50;
export const CD_OVERSOLD = 30;
export const CD_OVERBOUGHT = 75;
export const CD_SL_ATR = 2.0;
export const CD_TP_ATR = 4.0;
export const CD_MAX_BARS = 55;
export const CD_SMA_TOLERANCE = 0.92;
export const CD_EMA_TOLERANCE = 0.95;

/** Parameter Moon Phase + Rejection (v1.4, eksperimen hipotesis lunar). */
export const LR_WARMUP = 50;
export const LR_MOON_WINDOW_DAYS = 1.5;
export const LR_SL_ATR = 1.5;
export const LR_TP_ATR = 3.0;
export const LR_MAX_BARS = 16;
export const LR_SMA_TOLERANCE = 0.95;

/** Parameter SMC Sweep + FVG/OB (v1.5, eksperimen objektif ICT/SMC; v1.5.1: filter tren). */
/** 55 bar agar SMA 50 lima bar sebelumnya (kemiringan tren) selalu terisi. */
export const SMC_WARMUP = 55;
export const SMC_SWEEP_LOOKBACK = 20;
export const SMC_EQ_LOOKBACK = 40;
export const SMC_FVG_ATR = 0.25;
export const SMC_FVG_MAX_AGE = 15;
export const SMC_SL_ATR = 1.5;
export const SMC_TP_ATR = 3.0;
export const SMC_MAX_BARS = 25;
/** Jendela bar (i − 4 .. i) untuk mencari liquidity sweep. */
export const SMC_SWEEP_WINDOW = 5;
/** Ambang Premium ekstrem untuk exit (85% dealing range). */
export const SMC_PREMIUM_EXIT = 0.85;
/** Lebar minimum Bearish FVG "kuat" untuk exit (× ATR 14). */
export const SMC_BEAR_FVG_EXIT_ATR = 0.5;
/** Filter tren (v1.5.1): close ≥ 98% SMA 50. */
export const SMC_SMA_TOLERANCE = 0.98;
/** Filter tren (v1.5.1): kemiringan SMA 50 dibandingkan 5 bar sebelumnya. */
export const SMC_TREND_SLOPE_BARS = 5;

/**
 * Chaikin Money Flow `period` bar s.d. bar `i` (inklusif). `null` bila bar belum cukup
 * atau total volume 0 (mis. indeks tanpa volume).
 */
export function chaikinMoneyFlow(bars: readonly OhlcBar[], period = PB_CMF_PERIOD): (number | null)[] {
  const out: (number | null)[] = new Array(bars.length).fill(null);
  let mfv = 0;
  let vol = 0;
  const flow = (b: OhlcBar) => {
    const range = b.high - b.low;
    const v = b.volume ?? 0;
    return range > 0 ? (((b.close - b.low) - (b.high - b.close)) / range) * v : 0;
  };
  for (let i = 0; i < bars.length; i++) {
    mfv += flow(bars[i]);
    vol += bars[i].volume ?? 0;
    if (i >= period) {
      mfv -= flow(bars[i - period]);
      vol -= bars[i - period].volume ?? 0;
    }
    if (i >= period - 1 && vol > 1e-9) out[i] = mfv / vol;
  }
  return out;
}

export const STRATEGIES: Record<StrategyId, StrategyDef> = {
  EMA_CROSS: {
    id: "EMA_CROSS",
    label: "EMA 9 / 21 Crossover",
    description: "Entry saat golden cross EMA 9 di atas EMA 21, exit saat death cross atau SL/TP.",
    prepare(bars) {
      const c = bars.map((b) => b.close);
      const f = ema(c, 9);
      const s = ema(c, 21);
      const a = atr(bars, 14);
      const above = (i: number) => {
        const x = v(f, i);
        const y = v(s, i);
        return x !== null && y !== null ? x > y : null;
      };
      return {
        warmup: 21,
        entry: (i) => above(i) === true && above(i - 1) === false,
        exit: (i) => above(i) === false && above(i - 1) === true,
        atr: (i) => v(a, i),
      };
    },
  },
  RSI_REVERSION: {
    id: "RSI_REVERSION",
    label: "RSI(14) Mean Reversion",
    description: "Entry saat RSI naik menembus 30, exit saat RSI > 65 atau SL/TP.",
    prepare(bars) {
      const r = rsi(bars.map((b) => b.close), 14);
      const a = atr(bars, 14);
      return {
        warmup: 15,
        entry: (i) => {
          const now = v(r, i);
          const prev = v(r, i - 1);
          return now !== null && prev !== null && prev < RSI_ENTRY && now >= RSI_ENTRY;
        },
        exit: (i) => (v(r, i) ?? 0) > RSI_EXIT,
        atr: (i) => v(a, i),
      };
    },
  },
  BREAKOUT_20: {
    id: "BREAKOUT_20",
    label: "Donchian Breakout 20/10",
    description: "Entry saat close menembus high 20 bar sebelumnya, exit saat close menembus low 10 bar sebelumnya atau SL/TP.",
    prepare(bars) {
      const a = atr(bars, 14);
      const hi = (i: number, n: number) => {
        let m = -Infinity;
        for (let k = i - n; k < i; k++) m = Math.max(m, bars[k].high);
        return m;
      };
      const lo = (i: number, n: number) => {
        let m = Infinity;
        for (let k = i - n; k < i; k++) m = Math.min(m, bars[k].low);
        return m;
      };
      return {
        warmup: DONCHIAN_ENTRY,
        entry: (i) => i >= DONCHIAN_ENTRY && bars[i].close > hi(i, DONCHIAN_ENTRY),
        exit: (i) => i >= DONCHIAN_EXIT && bars[i].close < lo(i, DONCHIAN_EXIT),
        atr: (i) => v(a, i),
      };
    },
  },
  TRIPLE_BARRIER: {
    id: "TRIPLE_BARRIER",
    label: "Triple-Barrier Quant Signal",
    description: "Entry saat trend & momentum positif (close > EMA 20 > SMA 50, RSI > 50, histogram MACD > 0); exit di TP +2.5×ATR, SL −1.25×ATR, atau setelah 20 bar.",
    prepare(bars) {
      const c = bars.map((b) => b.close);
      const e20 = ema(c, 20);
      const s50 = sma(c, 50);
      const r = rsi(c, 14);
      const h = macd(c).histogram;
      const a = atr(bars, 14);
      const positive = (i: number) => {
        const e = v(e20, i);
        const s = v(s50, i);
        const rr = v(r, i);
        const hh = v(h, i);
        return e !== null && s !== null && rr !== null && hh !== null && c[i] > e && e > s && rr > 50 && hh > 0;
      };
      return {
        warmup: 50,
        entry: positive,
        exit: () => false,
        levels: (i, entryPrice) => {
          const x = v(a, i);
          return x === null ? { stopLoss: null, takeProfit: null } : { stopLoss: entryPrice - TB_SL_ATR * x, takeProfit: entryPrice + TB_TP_ATR * x };
        },
        maxBars: TB_MAX_BARS,
        atr: (i) => v(a, i),
      };
    },
  },
  IDX_PULLBACK: {
    id: "IDX_PULLBACK",
    label: "IDX Pullback & Akumulasi",
    description:
      "Entry saat tren masih sehat (close > SMA 50 atau EMA 20 ≥ 98,5% SMA 50), RSI sempat turun di bawah 45 dalam 3 bar terakhir lalu memantul, dan CMF 20 positif. Exit di SL −1,75×ATR, TP +3×ATR, RSI > 72, atau setelah 25 bar.",
    prepare(bars) {
      const c = bars.map((b) => b.close);
      const e20 = ema(c, 20);
      const s50 = sma(c, 50);
      const r = rsi(c, 14);
      const a = atr(bars, 14);
      const cmf = chaikinMoneyFlow(bars, PB_CMF_PERIOD);
      /** Volume 20 bar terakhir nol → filter akumulasi tidak memblokir. */
      const noVolume = (i: number) => {
        for (let k = Math.max(0, i - PB_CMF_PERIOD + 1); k <= i; k++) if ((bars[k].volume ?? 0) > 0) return false;
        return true;
      };
      const healthyTrend = (i: number) => {
        const s = v(s50, i);
        const e = v(e20, i);
        if (s === null) return false;
        return c[i] > s || (e !== null && e >= s * PB_EMA_TOLERANCE);
      };
      const pullbackRebound = (i: number) => {
        const now = v(r, i);
        const prev = v(r, i - 1);
        if (now === null || prev === null || i < 3) return false;
        let min = Infinity;
        for (let k = i - 3; k <= i - 1; k++) {
          const x = v(r, k);
          if (x === null) return false;
          min = Math.min(min, x);
        }
        return min < PB_RSI_DIP && now > prev && c[i] > c[i - 1];
      };
      const accumulation = (i: number) => {
        const m = v(cmf, i);
        if (m === null) return noVolume(i);
        return m > 0;
      };
      return {
        warmup: PB_WARMUP,
        entry: (i) => i >= PB_WARMUP && healthyTrend(i) && pullbackRebound(i) && accumulation(i),
        exit: (i) => (v(r, i) ?? 0) > PB_RSI_EXIT,
        levels: (i, entryPrice) => {
          const x = v(a, i);
          return x === null ? { stopLoss: null, takeProfit: null } : { stopLoss: entryPrice - PB_SL_ATR * x, takeProfit: entryPrice + PB_TP_ATR * x };
        },
        maxBars: PB_MAX_BARS,
        atr: (i) => v(a, i),
      };
    },
  },
  CYCLE_DSS: {
    id: "CYCLE_DSS",
    label: "Cycle DSS Bressert",
    description:
      "Entry saat DSS (13, 8, 3) memotong ke atas signal setelah oversold (< 30 dalam 4 bar terakhir), close naik, dan tren tidak rusak parah (close > 92% SMA 50 atau EMA 21 ≥ 95% SMA 50). Exit saat DSS memotong ke bawah signal dari overbought (> 75), SL −2×ATR, TP +4×ATR, atau setelah 55 bar.",
    prepare(bars) {
      const c = bars.map((b) => b.close);
      const { dss, signal } = dssBressert(bars, 13, 8, 3);
      const s50 = sma(c, 50);
      const e21 = ema(c, 21);
      const a = atr(bars, 14);
      const dssAt = (i: number) => v(dss, i);
      const crossUp = (i: number) => {
        const d0 = dssAt(i - 1);
        const s0 = v(signal, i - 1);
        const d1 = dssAt(i);
        const s1 = v(signal, i);
        return d0 !== null && s0 !== null && d1 !== null && s1 !== null && d0 <= s0 && d1 > s1;
      };
      const crossDown = (i: number) => {
        const d0 = dssAt(i - 1);
        const s0 = v(signal, i - 1);
        const d1 = dssAt(i);
        const s1 = v(signal, i);
        return d0 !== null && s0 !== null && d1 !== null && s1 !== null && d0 >= s0 && d1 < s1;
      };
      const windowStat = (from: number, to: number, pick: (a: number, b: number) => number, init: number) => {
        let out = init;
        for (let k = from; k <= to; k++) {
          const x = dssAt(k);
          if (x === null) return null;
          out = pick(out, x);
        }
        return out;
      };
      const trendOk = (i: number) => {
        const s = v(s50, i);
        if (s === null) return false;
        const e = v(e21, i);
        return c[i] > s * CD_SMA_TOLERANCE || (e !== null && e >= s * CD_EMA_TOLERANCE);
      };
      return {
        warmup: CD_WARMUP,
        entry: (i) => {
          if (i < CD_WARMUP || !crossUp(i)) return false;
          const minDss = windowStat(i - 3, i, Math.min, Infinity);
          return minDss !== null && minDss < CD_OVERSOLD && c[i] > c[i - 1] && trendOk(i);
        },
        exit: (i) => {
          if (!crossDown(i)) return false;
          const maxDss = windowStat(i - 2, i, Math.max, -Infinity);
          return maxDss !== null && maxDss > CD_OVERBOUGHT;
        },
        levels: (i, entryPrice) => {
          const x = v(a, i);
          return x === null ? { stopLoss: null, takeProfit: null } : { stopLoss: entryPrice - CD_SL_ATR * x, takeProfit: entryPrice + CD_TP_ATR * x };
        },
        maxBars: CD_MAX_BARS,
        atr: (i) => v(a, i),
      };
    },
  },
  LUNAR_REJECTION: {
    id: "LUNAR_REJECTION",
    label: "Moon Phase + Rejection",
    description:
      "Eksperimen objektif hipotesis lunar: entry saat candle di jendela New Moon (±1,5 hari) membentuk rejection bullish (close > open, penutupan di 40% atas range atau lower wick >= body) dan close > 95% SMA 50. Exit di jendela Full Moon, SL -1,5xATR, TP +3xATR, atau setelah 16 bar.",
    prepare(bars) {
      const c = bars.map((b) => b.close);
      const s50 = sma(c, 50);
      const a = atr(bars, 14);
      const bullishRejection = (i: number) => {
        const b = bars[i];
        const range = b.high - b.low;
        if (!(range > 0) || !(b.close > b.open)) return false;
        return (b.close - b.low) / range >= 0.6 || Math.min(b.open, b.close) - b.low >= b.close - b.open;
      };
      return {
        warmup: LR_WARMUP,
        entry: (i) => {
          if (i < LR_WARMUP || !isNearMoonPhase(bars[i].time, "NEW_MOON", LR_MOON_WINDOW_DAYS) || !bullishRejection(i)) return false;
          const s = v(s50, i);
          return s !== null && bars[i].close > s * LR_SMA_TOLERANCE;
        },
        exit: (i) => isNearMoonPhase(bars[i].time, "FULL_MOON", LR_MOON_WINDOW_DAYS),
        levels: (i, entryPrice) => {
          const x = v(a, i);
          return x === null ? { stopLoss: null, takeProfit: null } : { stopLoss: entryPrice - LR_SL_ATR * x, takeProfit: entryPrice + LR_TP_ATR * x };
        },
        maxBars: LR_MAX_BARS,
        atr: (i) => v(a, i),
      };
    },
  },
  SMC_SWEEP_FVG: {
    id: "SMC_SWEEP_FVG",
    label: "SMC Sweep + FVG/OB",
    description:
      "Eksperimen objektif ICT/SMC: entry di zona Discount (close <= 50% range 40 bar) saat terjadi liquidity sweep low 20 bar yang di-reclaim bullish ATAU retest Bullish FVG aktif dalam 15 bar terakhir, dengan konfirmasi close naik. Exit di Premium ekstrem (>= 85% range), Bearish FVG kuat, SL -1,5xATR, TP +3xATR, atau setelah 25 bar. Hanya saat tren sehat: close >= 98% SMA 50 dengan SMA 50 tidak menurun atau EMA 21 > SMA 50.",
    prepare(bars) {
      const n = bars.length;
      const a = atr(bars, 14);
      const c = bars.map((b) => b.close);
      const s50 = sma(c, 50);
      const e21 = ema(c, 21);
      // Filter tren (v1.5.1): hanya data s.d. bar i. Mencegah membeli sweep/FVG saat SMA 50 menukik turun.
      const healthyTrend = (i: number) => {
        const s = v(s50, i);
        const sPrev = v(s50, i - SMC_TREND_SLOPE_BARS);
        const e = v(e21, i);
        if (s === null) return false;
        if (bars[i].close < s * SMC_SMA_TOLERANCE) return false;
        return (sPrev !== null && s >= sPrev) || (e !== null && e > s);
      };
      // minLow20[k] = low terendah pada [k − 20 .. k − 1]; high40/low40 = rentang [i − 39 .. i].
      const minLow20: (number | null)[] = new Array(n).fill(null);
      const high40: (number | null)[] = new Array(n).fill(null);
      const low40: (number | null)[] = new Array(n).fill(null);
      for (let k = 0; k < n; k++) {
        if (k >= SMC_SWEEP_LOOKBACK) {
          let m = Infinity;
          for (let j = k - SMC_SWEEP_LOOKBACK; j < k; j++) m = Math.min(m, bars[j].low);
          minLow20[k] = m;
        }
        if (k >= SMC_EQ_LOOKBACK - 1) {
          let hi = -Infinity;
          let lo = Infinity;
          for (let j = k - SMC_EQ_LOOKBACK + 1; j <= k; j++) {
            hi = Math.max(hi, bars[j].high);
            lo = Math.min(lo, bars[j].low);
          }
          high40[k] = hi;
          low40[k] = lo;
        }
      }
      // (A) Liquidity sweep low 20 bar dalam 5 bar terakhir yang di-reclaim oleh close bar i.
      const sweepReclaim = (i: number) => {
        for (let k = i - SMC_SWEEP_WINDOW + 1; k <= i; k++) {
          const m = v(minLow20, k);
          if (m !== null && bars[k].low < m && bars[i].close > m) return true;
        }
        return false;
      };
      // (B) Retest Bullish FVG (terbentuk 1–15 bar lalu, belum pernah close di bawah bottom sebelum bar i).
      const fvgRetest = (i: number) => {
        for (let m = Math.max(2, i - SMC_FVG_MAX_AGE); m <= i - 1; m++) {
          const x = v(a, m);
          const bottom = bars[m - 2].high;
          const top = bars[m].low;
          if (x === null || !(top > bottom) || top - bottom < SMC_FVG_ATR * x) continue;
          let intact = true;
          for (let j = m + 1; j < i; j++) {
            if (bars[j].close < bottom) {
              intact = false;
              break;
            }
          }
          if (intact && bars[i].low <= top && bars[i].close >= bottom) return true;
        }
        return false;
      };
      return {
        warmup: SMC_WARMUP,
        entry: (i) => {
          if (i < SMC_WARMUP) return false;
          const hi = v(high40, i);
          const lo = v(low40, i);
          if (hi === null || lo === null) return false;
          const b = bars[i];
          if (b.close > (hi + lo) / 2) return false;
          if (!(b.close > b.open && b.close > bars[i - 1].close)) return false;
          if (!healthyTrend(i)) return false;
          return sweepReclaim(i) || fvgRetest(i);
        },
        exit: (i) => {
          const hi = v(high40, i);
          const lo = v(low40, i);
          if (hi !== null && lo !== null && bars[i].close >= lo + SMC_PREMIUM_EXIT * (hi - lo)) return true;
          const x = v(a, i);
          if (i < 2 || x === null) return false;
          return bars[i].high < bars[i - 2].low && bars[i - 2].low - bars[i].high >= SMC_BEAR_FVG_EXIT_ATR * x;
        },
        levels: (i, entryPrice) => {
          const x = v(a, i);
          return x === null ? { stopLoss: null, takeProfit: null } : { stopLoss: entryPrice - SMC_SL_ATR * x, takeProfit: entryPrice + SMC_TP_ATR * x };
        },
        maxBars: SMC_MAX_BARS,
        atr: (i) => v(a, i),
      };
    },
  },
};

export const STRATEGY_LIST = Object.values(STRATEGIES);
