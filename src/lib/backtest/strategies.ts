/**
 * Empat strategi backtest. Semua sinyal hanya memakai data s.d. close bar `i`;
 * engine mengeksekusinya di open bar `i + 1` (tanpa look-ahead).
 */
import type { OhlcBar } from "@/data/types";
import { atr, ema, macd, rsi, sma } from "@/lib/ta/indicators";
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
};

export const STRATEGY_LIST = Object.values(STRATEGIES);
