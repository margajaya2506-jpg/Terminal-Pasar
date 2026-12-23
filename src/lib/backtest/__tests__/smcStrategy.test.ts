import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, ema, sma } from "@/lib/ta/indicators";
import { compareAllStrategies, defaultConfig, runBacktest } from "../engine";
import {
  SMC_EQ_LOOKBACK,
  SMC_FVG_ATR,
  SMC_FVG_MAX_AGE,
  SMC_MAX_BARS,
  SMC_SL_ATR,
  SMC_SMA_TOLERANCE,
  SMC_SWEEP_LOOKBACK,
  SMC_TREND_SLOPE_BARS,
  SMC_TP_ATR,
  SMC_WARMUP,
  STRATEGIES,
  STRATEGY_LIST,
} from "../strategies";

const DAY = 86_400;
const T0 = Date.UTC(2024, 0, 1) / 1000;
/** Random walk deterministik (LCG) dengan sesekali spike turun (sweep) dan impuls naik (FVG). */
function walk(n: number, seed0: number, drift = 0): OhlcBar[] {
  let seed = seed0;
  const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
  const out: OhlcBar[] = [];
  let c = 1_000;
  for (let i = 0; i < n; i++) {
    const o = c;
    const shock = rnd() < 0.06 ? (rnd() < 0.5 ? -1 : 1) * 25 : 0;
    c = Math.max(50, c + (rnd() - 0.5) * 16 + drift + shock);
    const wickDown = rnd() < 0.08 ? 20 + rnd() * 15 : rnd() * 5;
    out.push({ time: T0 + i * DAY, open: o, high: Math.max(o, c) + rnd() * 5, low: Math.min(o, c) - wickDown, close: c, volume: 100 });
  }
  return out;
}
const cfg = () => ({ ...defaultConfig("CRYPTO", "SMC_SWEEP_FVG" as const), sizing: "equity" as const, initialCapital: 100_000 });

/** Implementasi acuan aturan spesifikasi (ditulis ulang terpisah dari strategies.ts). */
function reference(bars: readonly OhlcBar[]) {
  const a = atr(bars, 14);
  const s50 = sma(bars.map((b) => b.close), 50);
  const e21 = ema(bars.map((b) => b.close), 21);
  // Filter tren v1.5.1: close ≥ 98% SMA 50 dan (SMA 50 ≥ SMA 50 lima bar lalu ATAU EMA 21 > SMA 50).
  const trend = (i: number) => {
    const s = s50[i];
    if (s === null) return false;
    const sPrev = i - 5 >= 0 ? s50[i - 5] : null;
    const e = e21[i];
    return bars[i].close >= 0.98 * s && ((sPrev !== null && s >= sPrev) || (e !== null && e > s));
  };
  const hl40 = (i: number) => {
    const w = bars.slice(i - SMC_EQ_LOOKBACK + 1, i + 1);
    return { hi: Math.max(...w.map((b) => b.high)), lo: Math.min(...w.map((b) => b.low)) };
  };
  const minLow20 = (k: number) => (k < SMC_SWEEP_LOOKBACK ? null : Math.min(...bars.slice(k - SMC_SWEEP_LOOKBACK, k).map((b) => b.low)));
  const sweep = (i: number) => [i - 4, i - 3, i - 2, i - 1, i].some((k) => {
    const m = minLow20(k);
    return m !== null && bars[k].low < m && bars[i].close > m;
  });
  const fvg = (i: number) => {
    for (let m = Math.max(2, i - SMC_FVG_MAX_AGE); m < i; m++) {
      const x = a[m];
      const bottom = bars[m - 2].high;
      if (x === null || !(bars[m].low > bottom) || bars[m].low - bottom < SMC_FVG_ATR * x) continue;
      if (bars.slice(m + 1, i).some((b) => b.close < bottom)) continue;
      if (bars[i].low <= bars[m].low && bars[i].close >= bottom) return true;
    }
    return false;
  };
  const entry = (i: number) => {
    if (i < 55) return { ok: false, a: false, b: false, pre: false, trend: false };
    const { hi, lo } = hl40(i);
    const b = bars[i];
    const base = b.close <= (hi + lo) / 2 && b.close > b.open && b.close > bars[i - 1].close;
    // pre = semua syarat v1.5 tanpa filter tren
    const pre = base && (sweep(i) || fvg(i));
    const t = trend(i);
    const A = base && t && sweep(i);
    const B = base && t && fvg(i);
    return { ok: A || B, a: A, b: B, pre, trend: t };
  };
  const exit = (i: number) => {
    if (i < SMC_EQ_LOOKBACK - 1) return false;
    const { hi, lo } = hl40(i);
    if (bars[i].close >= lo + 0.85 * (hi - lo)) return true;
    return i >= 2 && a[i] !== null && bars[i].high < bars[i - 2].low && bars[i - 2].low - bars[i].high >= 0.5 * a[i]!;
  };
  return { entry, exit };
}

describe("SMC_SWEEP_FVG (SMC Sweep + FVG/OB)", () => {
  const bars = walk(700, 11);
  const s = STRATEGIES.SMC_SWEEP_FVG.prepare(bars);
  const ref = reference(bars);
  const idx = bars.map((_, i) => i);
  const entries = idx.filter((i) => s.entry(i));

  it("STRATEGY_LIST berisi 8 strategi termasuk SMC_SWEEP_FVG dengan parameter spesifikasi", () => {
    expect(STRATEGY_LIST).toHaveLength(8);
    expect(STRATEGY_LIST.map((x) => x.id)).toContain("SMC_SWEEP_FVG");
    expect(STRATEGIES.SMC_SWEEP_FVG.label).toBe("SMC Sweep + FVG/OB");
    expect(STRATEGIES.SMC_SWEEP_FVG.description).toContain("liquidity sweep low 20 bar");
    expect([SMC_WARMUP, SMC_SWEEP_LOOKBACK, SMC_EQ_LOOKBACK, SMC_FVG_ATR, SMC_FVG_MAX_AGE, SMC_SL_ATR, SMC_TP_ATR, SMC_MAX_BARS]).toEqual([55, 20, 40, 0.25, 15, 1.5, 3.0, 25]);
    // v1.5.1: filter tren, warmup 55 agar SMA 50 lima bar sebelumnya selalu terisi
    expect([SMC_SMA_TOLERANCE, SMC_TREND_SLOPE_BARS]).toEqual([0.98, 5]);
    expect(SMC_WARMUP).toBeGreaterThanOrEqual(50 + SMC_TREND_SLOPE_BARS - 1);
    expect(STRATEGIES.SMC_SWEEP_FVG.description).toContain("tren sehat: close >= 98% SMA 50 dengan SMA 50 tidak menurun atau EMA 21 > SMA 50");
    expect(s.warmup).toBe(55);
    expect(s.maxBars).toBe(25);
  });

  it("entry dan exit sama persis dengan implementasi acuan aturan spesifikasi", () => {
    for (const i of idx) {
      expect(s.entry(i)).toBe(ref.entry(i).ok);
      expect(s.exit(i)).toBe(ref.exit(i));
    }
  });

  it("kedua pemicu SMC muncul: (A) sweep + reclaim dan (B) retest Bullish FVG", () => {
    expect(entries.length).toBeGreaterThan(5);
    expect(entries.some((i) => ref.entry(i).a)).toBe(true);
    expect(entries.some((i) => ref.entry(i).b)).toBe(true);
    for (const i of entries) {
      expect(i).toBeGreaterThanOrEqual(SMC_WARMUP);
      expect(bars[i].close).toBeGreaterThan(bars[i].open);
      expect(bars[i].close).toBeGreaterThan(bars[i - 1].close);
    }
  });

  it("filter Discount: tren naik halus (close selalu di atas 50% range 40 bar) tidak pernah entry", () => {
    const up = Array.from({ length: 300 }, (_, i) => {
      const c = 1_000 + 3 * i + 4 * Math.sin(i / 3);
      const o = 1_000 + 3 * (i - 1) + 4 * Math.sin((i - 1) / 3);
      return { time: T0 + i * DAY, open: o, high: Math.max(o, c) + 2, low: Math.min(o, c) - 2, close: c, volume: 1 };
    });
    const sm = STRATEGIES.SMC_SWEEP_FVG.prepare(up);
    const r = reference(up);
    for (let i = 0; i < up.length; i++) expect(sm.entry(i)).toBe(r.entry(i).ok);
    expect(up.map((_, i) => i).filter((i) => sm.entry(i))).toEqual([]);
  });

  it("filter tren v1.5.1: sinyal acak hanya lolos saat tren sehat; sebagian sinyal v1.5 kini diblokir", () => {
    const pre = idx.filter((i) => ref.entry(i).pre);
    for (const i of entries) expect(ref.entry(i).trend).toBe(true);
    expect(pre.filter((i) => !ref.entry(i).trend).length).toBeGreaterThan(0);
    expect(entries.length).toBeLessThan(pre.length);
  });

  it("downtrend tajam: sweep low 20 bar + reclaim bullish DIBLOKIR; tren SMA 50 naik: pola yang sama LOLOS", () => {
    /** 100 bar tren (slope per bar), lalu pullback 4 bar, sweep low 20 bar di bar 104 dan reclaim bullish di bar 105. */
    const scenario = (slope: number) => {
      const out: OhlcBar[] = [];
      let prev = 1_000;
      for (let i = 0; i < 100; i++) {
        const c = 1_000 + slope * i + 2 * Math.sin(i);
        out.push({ time: T0 + i * DAY, open: prev, high: Math.max(prev, c) + 3, low: Math.min(prev, c) - 3, close: c, volume: 1 });
        prev = c;
      }
      const L = prev;
      const tail: [number, number, number, number][] = [
        [L, L + 1, L - 12, L - 10],
        [L - 10, L - 9, L - 22, L - 20],
        [L - 20, L - 19, L - 32, L - 30],
        [L - 30, L - 29, L - 43, L - 40],
        [L - 40, L - 39, L - 75, L - 42], // bar 104: sweep (low jauh di bawah low 20 bar)
        [L - 42, L - 36, L - 43, L - 38], // bar 105: reclaim bullish, close naik, masih di Discount
      ];
      tail.forEach(([o, h, l, c], k) => out.push({ time: T0 + (100 + k) * DAY, open: o, high: h, low: l, close: c, volume: 1 }));
      return out;
    };
    const i = 105;
    const down = scenario(-4);
    const rDown = reference(down).entry(i);
    const s50d = sma(down.map((b) => b.close), 50);
    expect(rDown.pre).toBe(true); // tanpa filter tren (v1.5) pola ini memicu entry
    expect(down[i].close).toBeLessThan(s50d[i]! * SMC_SMA_TOLERANCE); // jauh di bawah SMA 50
    expect(s50d[i]!).toBeLessThan(s50d[i - SMC_TREND_SLOPE_BARS]!); // SMA 50 menukik
    expect(STRATEGIES.SMC_SWEEP_FVG.prepare(down).entry(i)).toBe(false);

    const up = scenario(2);
    const rUp = reference(up).entry(i);
    const s50u = sma(up.map((b) => b.close), 50);
    expect(rUp.pre).toBe(true);
    expect(rUp.a).toBe(true); // pemicu sweep + reclaim
    expect(up[i].close).toBeGreaterThanOrEqual(s50u[i]! * SMC_SMA_TOLERANCE);
    expect(s50u[i]!).toBeGreaterThanOrEqual(s50u[i - SMC_TREND_SLOPE_BARS]!);
    expect(STRATEGIES.SMC_SWEEP_FVG.prepare(up).entry(i)).toBe(true);
  });

  it("tanpa look-ahead: sinyal di bar i sama dengan prepare(bars[0..i])", () => {
    for (let i = 0; i < bars.length; i += 3) {
      const cut = STRATEGIES.SMC_SWEEP_FVG.prepare(bars.slice(0, i + 1));
      expect(cut.entry(i)).toBe(s.entry(i));
      expect(cut.exit(i)).toBe(s.exit(i));
    }
  });

  it("backtest deterministik: entry di open bar berikutnya, SL −1,5×ATR, TP +3×ATR, maks. 25 bar", () => {
    const r1 = runBacktest(bars, cfg());
    const r2 = runBacktest(bars, cfg());
    expect(r1).toEqual(r2);
    expect(r1.trades.length).toBeGreaterThan(3);
    const a = atr(bars, 14);
    for (const t of r1.trades) {
      const i = t.entryIndex - 1;
      expect(entries).toContain(i);
      expect(t.entryPrice).toBe(bars[t.entryIndex].open);
      expect(t.stopLoss).toBeCloseTo(t.entryPrice - 1.5 * a[i]!, 9);
      expect(t.takeProfit).toBeCloseTo(t.entryPrice + 3 * a[i]!, 9);
      expect(t.barsHeld).toBeLessThanOrEqual(25);
      if (t.exitReason === "SIGNAL") expect(ref.exit(t.exitIndex - 1)).toBe(true);
    }
  });

  it("ikut compareAllStrategies (8 baris)", () => {
    const rows = compareAllStrategies(bars, { ...defaultConfig("CRYPTO"), sizing: "equity", initialCapital: 100_000 });
    expect(rows).toHaveLength(8);
    const row = rows.find((r) => r.strategyId === "SMC_SWEEP_FVG")!;
    expect(row.name).toBe("SMC Sweep + FVG/OB");
    expect(row.result).toEqual(runBacktest(bars, { ...cfg() }));
  });
});
