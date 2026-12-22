import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartInterval, OhlcBar } from "@/data/types";
import { atr } from "@/lib/ta/indicators";
import { CLOSED_CANDLE_GRACE_SEC, MIN_SETUP_BARS, SETUP_MULTIPLIERS, computeAdaptiveSetup, evaluateMtfAlignment, evaluateSetupProgress, sameSetup, setupBars, setupMetrics, updateSetupLevel, type AdaptiveSetup, higherTimeframeFor, localBias, modeForInterval, setupSummary, tickStep } from "../adaptiveSetup";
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

describe("useClosedCandle (level dari candle yang sudah tutup)", () => {
  const base = trend(80, 1_000, 2, 12, 300);
  /** Candle live terakhir dengan close/high/low berubah-ubah seperti tick WebSocket/polling. */
  const withLive = (close: number): OhlcBar[] => {
    const prev = base[base.length - 1];
    return [...base, { time: prev.time + 300, open: prev.close, high: Math.max(prev.close, close) + 3, low: Math.min(prev.close, close) - 3, close, volume: 500 }];
  };
  const opts = { interval: "5m" as ChartInterval, market: "US" as const, decimals: 2, useClosedCandle: true };

  it("Entry/SL/TP identik meski close candle live berubah-ubah", () => {
    const ref = computeAdaptiveSetup({ ...opts, bars: withLive(1_160) })!;
    for (const close of [1_100, 1_158.37, 1_175, 1_210.5, 1_140]) {
      const s = computeAdaptiveSetup({ ...opts, bars: withLive(close) })!;
      expect({ entry: s.entry, stopLoss: s.stopLoss, target1: s.target1, target2: s.target2, atr: s.atr, bias: s.bias }).toEqual({
        entry: ref.entry,
        stopLoss: ref.stopLoss,
        target1: ref.target1,
        target2: ref.target2,
        atr: ref.atr,
        bias: ref.bias,
      });
      expect(sameSetup(ref, s)).toBe(true);
    }
    expect(ref.entry).toBe(base[base.length - 1].close);
    expect(ref.anchorTime).toBe(base[base.length - 1].time);
  });

  it("tanpa useClosedCandle level mengikuti candle terakhir (perilaku Bar Replay)", () => {
    const a = computeAdaptiveSetup({ ...opts, useClosedCandle: false, bars: withLive(1_150) })!;
    const b = computeAdaptiveSetup({ ...opts, useClosedCandle: false, bars: withLive(1_190) })!;
    expect(a.entry).toBe(1_150);
    expect(b.entry).toBe(1_190);
    expect(b.anchorTime).toBe(withLive(1_190).at(-1)!.time);
    expect(sameSetup(a, b)).toBe(false);
  });

  it("bar pas MIN_SETUP_BARS tidak dipotong; candle yang sudah lewat masa intervalnya tetap dipakai", () => {
    const few = trend(MIN_SETUP_BARS, 100, 1, 2);
    expect(setupBars({ bars: few, interval: "1D", useClosedCandle: true })).toHaveLength(MIN_SETUP_BARS);
    const daily = trend(40, 100, 1, 2);
    const last = daily[daily.length - 1];
    expect(setupBars({ bars: daily, interval: "1D", useClosedCandle: true, nowSec: last.time + 3_600 })).toHaveLength(39);
    expect(setupBars({ bars: daily, interval: "1D", useClosedCandle: true, nowSec: last.time + 86_400 })).toHaveLength(39);
    expect(setupBars({ bars: daily, interval: "1D", useClosedCandle: true, nowSec: last.time + 86_400 + CLOSED_CANDLE_GRACE_SEC })).toHaveLength(40);
  });
});

describe("evaluateSetupProgress", () => {
  const long = { bias: "LONG" as const, entry: 100, stopLoss: 95, target1: 110, target2: 120 };
  const short = { bias: "SHORT" as const, entry: 100, stopLoss: 105, target1: 90, target2: 80 };
  const bar = (time: number, low: number, high: number) => ({ time, low, high });

  it("LONG: ACTIVE dengan unrealizedPct bertanda", () => {
    expect(evaluateSetupProgress(long, 100.8)).toEqual({ status: "ACTIVE", unrealizedPct: 0.8, hitTime: null });
    expect(evaluateSetupProgress(long, 98, [bar(1, 97, 103)])).toMatchObject({ status: "ACTIVE", unrealizedPct: -2 });
  });

  it("LONG: HIT_TP1, HIT_TP2, HIT_SL", () => {
    expect(evaluateSetupProgress(long, 108, [bar(1, 99, 111)])).toMatchObject({ status: "HIT_TP1", hitTime: 1 });
    expect(evaluateSetupProgress(long, 110.5)).toMatchObject({ status: "HIT_TP1", hitTime: null });
    expect(evaluateSetupProgress(long, 115, [bar(1, 99, 111), bar(2, 109, 121)])).toMatchObject({ status: "HIT_TP2", hitTime: 2 });
    expect(evaluateSetupProgress(long, 96, [bar(1, 94.5, 101)])).toMatchObject({ status: "HIT_SL", hitTime: 1, unrealizedPct: -4 });
    expect(evaluateSetupProgress(long, 94)).toMatchObject({ status: "HIT_SL" });
  });

  it("LONG: SL dan TP tersentuh di bar yang sama → HIT_SL (konservatif)", () => {
    expect(evaluateSetupProgress(long, 112, [bar(1, 94, 121)])).toMatchObject({ status: "HIT_SL", hitTime: 1 });
    expect(evaluateSetupProgress(long, 112, [bar(1, 94, 111)])).toMatchObject({ status: "HIT_SL" });
  });

  it("LONG: TP1 tercatat lebih dulu tidak turun lagi saat harga kembali ke SL", () => {
    expect(evaluateSetupProgress(long, 94, [bar(1, 99, 111), bar(2, 93, 100)])).toMatchObject({ status: "HIT_TP1", hitTime: 1 });
  });

  it("SHORT: ACTIVE, HIT_TP1, HIT_TP2, HIT_SL, dan aturan konservatif", () => {
    expect(evaluateSetupProgress(short, 99)).toMatchObject({ status: "ACTIVE", unrealizedPct: 1 });
    expect(evaluateSetupProgress(short, 101, [bar(1, 98, 102)])).toMatchObject({ status: "ACTIVE", unrealizedPct: -1 });
    expect(evaluateSetupProgress(short, 92, [bar(1, 89.5, 101)])).toMatchObject({ status: "HIT_TP1", hitTime: 1 });
    expect(evaluateSetupProgress(short, 85, [bar(1, 89, 101), bar(2, 79, 90)])).toMatchObject({ status: "HIT_TP2", hitTime: 2 });
    expect(evaluateSetupProgress(short, 104, [bar(1, 99, 105.5)])).toMatchObject({ status: "HIT_SL", hitTime: 1 });
    expect(evaluateSetupProgress(short, 95, [bar(1, 79, 106)])).toMatchObject({ status: "HIT_SL", hitTime: 1 });
  });

  it("hasil dari computeAdaptiveSetup bisa langsung dievaluasi", () => {
    const s = computeAdaptiveSetup({ bars: trend(60, 500, 1, 6), interval: "1D", market: "US", decimals: 2 })!;
    expect(evaluateSetupProgress(s, s.entry).status).toBe("ACTIVE");
    expect(evaluateSetupProgress(s, s.target2).status).toBe("HIT_TP2");
    expect(evaluateSetupProgress(s, s.stopLoss).status).toBe("HIT_SL");
  });
});

describe("useChartStore lockSetup / unlockSetup", () => {
  const mem = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() {
      return mem.size;
    },
  });
  let S: typeof import("@/store/useChartStore");
  const setupA = computeAdaptiveSetup({ bars: trend(60, 500, 1, 6), interval: "1D", market: "US", decimals: 2 })!;
  const setupB = computeAdaptiveSetup({ bars: trend(60, 900, 2, 10, 3_600), interval: "1H", market: "US", decimals: 2 })!;

  beforeAll(async () => {
    S = await import("@/store/useChartStore");
  });
  beforeEach(() => {
    mem.clear();
    S.useChartStore.setState({ lockedSetups: {} });
  });

  it("kunci per `${assetKey}:${interval}` dan buka kunci", () => {
    const kD = S.setupLockKey("US:AAPL", "1D");
    const kH = S.setupLockKey("US:AAPL", "1H");
    expect(kD).toBe("US:AAPL:1D");
    S.useChartStore.getState().lockSetup(kD, setupA, 1_000);
    S.useChartStore.getState().lockSetup(kH, setupB, 2_000);
    const locked = S.useChartStore.getState().lockedSetups;
    expect(Object.keys(locked).sort()).toEqual([kD, kH]);
    expect(locked[kD]).toEqual({ ...setupA, lockedAt: 1_000 });
    expect(locked[kH].entry).toBe(setupB.entry);
    S.useChartStore.getState().unlockSetup(kD);
    expect(Object.keys(S.useChartStore.getState().lockedSetups)).toEqual([kH]);
    S.useChartStore.getState().unlockSetup("US:MSFT:1D");
    expect(Object.keys(S.useChartStore.getState().lockedSetups)).toEqual([kH]);
  });

  it("snapshot hanya level AdaptiveSetup (tanpa key/interval/htf) dan disimpan ke localStorage", () => {
    const live = { ...setupA, key: "US:AAPL", interval: "1D" as const, htf: null };
    S.useChartStore.getState().lockSetup("US:AAPL:1D", live as AdaptiveSetup, 5);
    const saved = S.useChartStore.getState().lockedSetups["US:AAPL:1D"] as unknown as Record<string, unknown>;
    expect("key" in saved || "htf" in saved || "interval" in saved).toBe(false);
    const persisted = JSON.parse(mem.get("terminal-pasar:chart") ?? "{}");
    expect(persisted.state.lockedSetups["US:AAPL:1D"].lockedAt).toBe(5);
  });

  it("maksimal 50 kunci terbaru", () => {
    for (let i = 0; i < 55; i++) S.useChartStore.getState().lockSetup(`IDX:S${i}:1D`, setupA, 1_000 + i);
    const keys = Object.keys(S.useChartStore.getState().lockedSetups);
    expect(keys).toHaveLength(S.MAX_LOCKED_SETUPS);
    expect(keys).not.toContain("IDX:S0:1D");
    expect(keys).not.toContain("IDX:S4:1D");
    expect(keys).toContain("IDX:S5:1D");
    expect(keys).toContain("IDX:S54:1D");
  });
});

describe("updateSetupLevel (geser level di chart)", () => {
  const mk = (bias: "LONG" | "SHORT", entry: number, stopLoss: number, target1: number, target2: number): AdaptiveSetup => ({
    mode: "SWING",
    bias,
    autoBias: bias,
    biasOverridden: false,
    entry,
    stopLoss,
    target1,
    target2,
    atr: 5,
    ...setupMetrics({ entry, stopLoss, target1, target2 }),
    anchorTime: 1_790_000_000,
  });
  const long = mk("LONG", 100, 95, 110, 120);
  const short = mk("SHORT", 100, 105, 90, 80);

  it("LONG: geser SL, TP1, TP2, Entry dengan R:R & persen dihitung ulang", () => {
    const sl = updateSetupLevel(long, "stopLoss", 97.504, "US", 2);
    expect(sl).toMatchObject({ stopLoss: 97.5, entry: 100, rr1: 4, rr2: 8, slPct: -2.5, tp1Pct: 10, tp2Pct: 20 });
    const tp1 = updateSetupLevel(long, "target1", 107.5, "US", 2);
    expect(tp1).toMatchObject({ target1: 107.5, rr1: 1.5, rr2: 4, tp1Pct: 7.5 });
    const tp2 = updateSetupLevel(long, "target2", 130, "US", 2);
    expect(tp2).toMatchObject({ target2: 130, rr2: 6, tp2Pct: 30 });
    const en = updateSetupLevel(long, "entry", 102, "US", 2);
    expect(en).toMatchObject({ entry: 102, stopLoss: 95, rr1: 1.14, rr2: 2.57, slPct: -6.86, tp1Pct: 7.84, tp2Pct: 17.65 });
    // field lain tidak berubah
    expect(en).toMatchObject({ mode: "SWING", bias: "LONG", atr: 5, anchorTime: 1_790_000_000 });
    expect(long.entry).toBe(100);
  });

  it("SHORT: geser SL, TP1, TP2, Entry", () => {
    expect(updateSetupLevel(short, "stopLoss", 102, "US", 2)).toMatchObject({ stopLoss: 102, rr1: 5, rr2: 10, slPct: 2 });
    expect(updateSetupLevel(short, "target1", 94, "US", 2)).toMatchObject({ target1: 94, rr1: 1.2, tp1Pct: -6 });
    expect(updateSetupLevel(short, "target2", 70, "US", 2)).toMatchObject({ target2: 70, rr2: 6, tp2Pct: -30 });
    expect(updateSetupLevel(short, "entry", 98, "US", 2)).toMatchObject({ entry: 98, rr1: 1.14, slPct: 7.14 });
  });

  it("anti-terbalik LONG: ditahan minimal 1 tick dari tetangga, SL > 0", () => {
    expect(updateSetupLevel(long, "stopLoss", 130, "US", 2).stopLoss).toBe(99.99);
    expect(updateSetupLevel(long, "stopLoss", -5, "US", 2).stopLoss).toBe(0.01);
    expect(updateSetupLevel(long, "entry", 90, "US", 2).entry).toBe(95.01);
    expect(updateSetupLevel(long, "entry", 115, "US", 2).entry).toBe(109.99);
    expect(updateSetupLevel(long, "target1", 99, "US", 2).target1).toBe(100.01);
    expect(updateSetupLevel(long, "target1", 125, "US", 2).target1).toBe(119.99);
    expect(updateSetupLevel(long, "target2", 105, "US", 2).target2).toBe(110.01);
  });

  it("anti-terbalik SHORT: urutan SL > Entry > TP1 > TP2 > 0", () => {
    expect(updateSetupLevel(short, "stopLoss", 90, "US", 2).stopLoss).toBe(100.01);
    expect(updateSetupLevel(short, "entry", 110, "US", 2).entry).toBe(104.99);
    expect(updateSetupLevel(short, "entry", 85, "US", 2).entry).toBe(90.01);
    expect(updateSetupLevel(short, "target1", 101, "US", 2).target1).toBe(99.99);
    expect(updateSetupLevel(short, "target1", 75, "US", 2).target1).toBe(80.01);
    expect(updateSetupLevel(short, "target2", 95, "US", 2).target2).toBe(89.99);
    expect(updateSetupLevel(short, "target2", -3, "US", 2).target2).toBe(0.01);
  });

  it("tetangga terlalu rapat → nilai lama dipertahankan; harga tidak valid diabaikan", () => {
    const tight = mk("LONG", 100, 99.99, 100.01, 100.02);
    expect(updateSetupLevel(tight, "entry", 100.5, "US", 2)).toBe(tight);
    expect(updateSetupLevel(long, "target1", Number.NaN, "US", 2)).toBe(long);
    expect(updateSetupLevel(long, "target1", 110.001, "US", 2)).toBe(long);
  });

  it("IDX: dibulatkan ke fraksi BEI dan jarak minimal 1 tick memakai fraksi di batas", () => {
    const idx = mk("LONG", 4_980, 4_800, 5_300, 5_600);
    const t = updateSetupLevel(idx, "target1", 5_312, "IDX", 0);
    expect(t.target1).toBe(5_300 + 25 * Math.round(12 / 25)); // tick 25 di ≥ 5.000
    expect(updateSetupLevel(idx, "target1", 5_313, "IDX", 0).target1).toBe(5_325);
    expect(updateSetupLevel(idx, "stopLoss", 4_833, "IDX", 0).stopLoss).toBe(4_830); // tick 10 di 2.000–4.999
    for (const [f, p] of [["entry", 3_000], ["stopLoss", 6_000], ["target1", 4_000], ["target2", 5_000]] as const) {
      const r = updateSetupLevel(idx, f, p, "IDX", 0);
      for (const v of [r.entry, r.stopLoss, r.target1, r.target2]) expect(isValidIdx(v), `${f} ${v}`).toBe(true);
      expect(r.stopLoss < r.entry && r.entry < r.target1 && r.target1 < r.target2).toBe(true);
    }
    expect(updateSetupLevel(idx, "stopLoss", 6_000, "IDX", 0).stopLoss).toBe(4_970);
    expect(updateSetupLevel(idx, "entry", 5_400, "IDX", 0).entry).toBe(5_275);
    const lowIdx = mk("SHORT", 200, 210, 190, 180);
    expect(updateSetupLevel(lowIdx, "entry", 189, "IDX", 0).entry).toBe(191); // fraksi 1 di < 200
    expect(updateSetupLevel(lowIdx, "stopLoss", 150, "IDX", 0).stopLoss).toBe(202); // di atas 200 fraksi 2
  });
});
