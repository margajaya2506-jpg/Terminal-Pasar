import { describe, expect, it } from "vitest";
import type { ChartInterval, OhlcBar } from "@/data/types";
import { atr } from "@/lib/ta/indicators";
import { MIN_SETUP_BARS, SETUP_MULTIPLIERS, computeAdaptiveSetup, evaluateMtfAlignment, higherTimeframeFor, localBias, modeForInterval, setupSummary, tickStep } from "../adaptiveSetup";
import { idxTickSize } from "../ticks";

/** Deret naik dengan range candle `range` (ATR ≈ range). */
const trend = (n: number, start: number, slope: number, range: number, stepSec = 86_400): OhlcBar[] =>
  Array.from({ length: n }, (_, i) => {
    const c = start + i * slope;
    return { time: 1_790_000_000 + i * stepSec, open: c - slope / 2, high: c + range / 2, low: c - range / 2, close: c, volume: 1000 };
  });

const isValidIdx = (p: number) => Number.isInteger(p) && p % idxTickSize(p) === 0;

describe("modeForInterval", () => {
  it("1m/5m SCALP, 15m–4H INTRADAY, 1D/1W SWING", () => {
    const expected: Record<ChartInterval, string> = { "1m": "SCALP", "5m": "SCALP", "15m": "INTRADAY", "30m": "INTRADAY", "1H": "INTRADAY", "4H": "INTRADAY", "1D": "SWING", "1W": "SWING" };
    for (const [iv, mode] of Object.entries(expected)) expect(modeForInterval(iv as ChartInterval), iv).toBe(mode);
  });
});

describe("computeAdaptiveSetup", () => {
  it("1m (SCALP) jauh lebih ketat daripada 1D (SWING) karena ATR dari bar timeframe aktif", () => {
    // Harga sama (~9.000), range candle 1m kecil (10) vs harian besar (200).
    const m1 = computeAdaptiveSetup({ bars: trend(120, 8_900, 1, 10, 60), interval: "1m", market: "US", decimals: 2 })!;
    const d1 = computeAdaptiveSetup({ bars: trend(120, 8_900, 1, 200), interval: "1D", market: "US", decimals: 2 })!;
    expect(m1.mode).toBe("SCALP");
    expect(d1.mode).toBe("SWING");
    expect(Math.abs(m1.slPct)).toBeLessThan(Math.abs(d1.slPct) / 10);
    expect(Math.abs(m1.tp2Pct)).toBeLessThan(Math.abs(d1.tp2Pct) / 10);
    // Kelipatan ATR sesuai mode (US dibulatkan 2 desimal).
    const a = atr(trend(120, 8_900, 1, 10, 60), 14).at(-1)!;
    expect(m1.entry - m1.stopLoss).toBeCloseTo(SETUP_MULTIPLIERS.SCALP.sl * a, 1);
    expect(m1.target1 - m1.entry).toBeCloseTo(SETUP_MULTIPLIERS.SCALP.tp1 * a, 1);
    expect(m1.target2 - m1.entry).toBeCloseTo(SETUP_MULTIPLIERS.SCALP.tp2 * a, 1);
    expect(m1.rr1).toBeCloseTo(1.5, 1);
    expect(m1.rr2).toBeCloseTo(2.5, 1);
  });

  it("INTRADAY & SWING memakai multiplier masing-masing", () => {
    const bars = trend(80, 100, 0.2, 2);
    const a = atr(bars, 14).at(-1)!;
    const intra = computeAdaptiveSetup({ bars, interval: "1H", market: "US", decimals: 2 })!;
    const swing = computeAdaptiveSetup({ bars, interval: "1D", market: "US", decimals: 2 })!;
    expect(intra.mode).toBe("INTRADAY");
    expect(intra.target2 - intra.entry).toBeCloseTo(3.25 * a, 1);
    expect(swing.target2 - swing.entry).toBeCloseTo(4.0 * a, 1);
    expect(swing.target1 - swing.entry).toBeCloseTo(2.5 * a, 1);
  });

  it("mode override menimpa pemetaan otomatis", () => {
    const bars = trend(80, 100, 0.2, 2, 60);
    const auto = computeAdaptiveSetup({ bars, interval: "1m", market: "US", decimals: 2, modeOverride: "AUTO" })!;
    const swing = computeAdaptiveSetup({ bars, interval: "1m", market: "US", decimals: 2, modeOverride: "SWING" })!;
    expect(auto.mode).toBe("SCALP");
    expect(swing.mode).toBe("SWING");
    expect(swing.target2 - swing.entry).toBeGreaterThan(auto.target2 - auto.entry);
  });

  it("IDX: semua level di fraksi BEI yang sah dan berjarak ≥ 1 tick", () => {
    // ATR sangat kecil (1) di harga 4.990-an: tanpa pengaman, SL/TP akan menempel di Entry.
    const bars = trend(60, 4_960, 0.5, 1);
    const s = computeAdaptiveSetup({ bars, interval: "1m", market: "IDX", decimals: 0 })!;
    for (const p of [s.entry, s.stopLoss, s.target1, s.target2]) expect(isValidIdx(p), String(p)).toBe(true);
    expect(s.entry - s.stopLoss).toBeGreaterThanOrEqual(tickStep(s.entry, -1, "IDX", 0));
    expect(s.target1 - s.entry).toBeGreaterThanOrEqual(idxTickSize(s.entry));
    expect(s.target2 - s.target1).toBeGreaterThanOrEqual(idxTickSize(s.target1));
    // Melintasi batas fraksi 5.000 (tick 10 → 25).
    const cross = computeAdaptiveSetup({ bars: trend(60, 4_900, 1.6, 60), interval: "1D", market: "IDX", decimals: 0 })!;
    for (const p of [cross.entry, cross.stopLoss, cross.target1, cross.target2]) expect(isValidIdx(p), String(p)).toBe(true);
    expect(cross.target2).toBeGreaterThan(5_000);
  });

  it("bias SHORT: SL di atas Entry, target di bawah; persen bertanda", () => {
    const bars = trend(80, 300, -1, 4);
    expect(localBias(bars)).toBe("SHORT");
    const s = computeAdaptiveSetup({ bars, interval: "15m", market: "IDX", decimals: 0 })!;
    expect(s.bias).toBe("SHORT");
    expect(s.stopLoss).toBeGreaterThan(s.entry);
    expect(s.target1).toBeLessThan(s.entry);
    expect(s.target2).toBeLessThan(s.target1);
    expect(s.slPct).toBeGreaterThan(0);
    expect(s.tp1Pct).toBeLessThan(0);
    for (const p of [s.entry, s.stopLoss, s.target1, s.target2]) expect(isValidIdx(p)).toBe(true);
  });

  it("bar terlalu sedikit → null; ringkasan legend", () => {
    expect(computeAdaptiveSetup({ bars: trend(MIN_SETUP_BARS - 1, 100, 1, 2), interval: "1D", market: "US", decimals: 2 })).toBeNull();
    expect(setupSummary({ mode: "SCALP", bias: "LONG", slPct: -0.4, tp1Pct: 0.7, tp2Pct: 1.2 })).toBe("SCALP · LONG · SL −0.4% · TP1 +0.7% · TP2 +1.2%");
  });
});

describe("Multi-Timeframe & arah manual", () => {
  it("higherTimeframeFor: 1m→15m, 5m/15m→1H, 30m→4H, 1H/4H→1D, 1D→1W, 1W→null", () => {
    const expected: Record<ChartInterval, ChartInterval | null> = { "1m": "15m", "5m": "1H", "15m": "1H", "30m": "4H", "1H": "1D", "4H": "1D", "1D": "1W", "1W": null };
    for (const [iv, htf] of Object.entries(expected)) expect(higherTimeframeFor(iv as ChartInterval), iv).toBe(htf);
  });

  it("biasOverride LONG/SHORT membalik posisi SL dan TP1/TP2 dengan ATR & fraksi tick yang sama", () => {
    const bars = trend(80, 3_000, 4, 40); // bias lokal LONG
    const base = { bars, interval: "15m" as const, market: "IDX" as const, decimals: 0 };
    const auto = computeAdaptiveSetup({ ...base, biasOverride: "AUTO" })!;
    const long = computeAdaptiveSetup({ ...base, biasOverride: "LONG" })!;
    const short = computeAdaptiveSetup({ ...base, biasOverride: "SHORT" })!;
    expect(auto).toMatchObject({ bias: "LONG", autoBias: "LONG", biasOverridden: false });
    expect(long).toMatchObject({ bias: "LONG", biasOverridden: true, stopLoss: auto.stopLoss, target1: auto.target1, target2: auto.target2 });
    expect(short).toMatchObject({ bias: "SHORT", autoBias: "LONG", biasOverridden: true, entry: auto.entry, atr: auto.atr });
    expect(short.stopLoss).toBeGreaterThan(short.entry);
    expect(short.target1).toBeLessThan(short.entry);
    expect(short.target2).toBeLessThan(short.target1);
    expect(short.slPct).toBeGreaterThan(0);
    expect(short.tp2Pct).toBeLessThan(0);
    // Jarak sama (dalam toleransi 1 tick) karena ATR & multiplier sama.
    expect(Math.abs(short.stopLoss - short.entry - (long.entry - long.stopLoss))).toBeLessThanOrEqual(10);
    expect(Math.abs(short.entry - short.target2 - (long.target2 - long.entry))).toBeLessThanOrEqual(10);
    for (const p of [short.entry, short.stopLoss, short.target1, short.target2]) expect(isValidIdx(p), String(p)).toBe(true);
    // Override LONG pada tren turun.
    const down = computeAdaptiveSetup({ bars: trend(80, 300, -1, 4), interval: "1H", market: "US", decimals: 2, biasOverride: "LONG" })!;
    expect(down.autoBias).toBe("SHORT");
    expect(down.stopLoss).toBeLessThan(down.entry);
    expect(down.target2).toBeGreaterThan(down.target1);
  });

  it("evaluateMtfAlignment: ALIGNED, COUNTER_TREND, null", () => {
    expect(evaluateMtfAlignment("LONG", "LONG")).toBe("ALIGNED");
    expect(evaluateMtfAlignment("SHORT", "SHORT")).toBe("ALIGNED");
    expect(evaluateMtfAlignment("SHORT", "LONG")).toBe("COUNTER_TREND");
    expect(evaluateMtfAlignment("LONG", "SHORT")).toBe("COUNTER_TREND");
    expect(evaluateMtfAlignment("LONG", null)).toBeNull();
    // Contoh nyata: 15m turun (SHORT) di dalam tren 1H naik (LONG) → counter-trend.
    const ltf = computeAdaptiveSetup({ bars: trend(60, 2_400, -1, 3), interval: "15m", market: "US", decimals: 2 })!;
    expect(evaluateMtfAlignment(ltf.bias, localBias(trend(60, 2_000, 5, 10)))).toBe("COUNTER_TREND");
  });
});
