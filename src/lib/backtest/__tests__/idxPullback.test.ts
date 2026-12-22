import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, ema, rsi, sma } from "@/lib/ta/indicators";
import { defaultConfig, runBacktest } from "../engine";
import { PB_MAX_BARS, PB_RSI_EXIT, PB_SL_ATR, PB_TP_ATR, PB_WARMUP, STRATEGIES, chaikinMoneyFlow } from "../strategies";

const DAY = 86_400;
const T0 = 1_790_000_000;
type Shape = "mid" | "high" | "low";
/** Uptrend bergelombang: ada pullback berkala tanpa merusak tren besar. */
function series(n: number, shape: Shape = "mid", volume = 1_000): OhlcBar[] {
  const close = (i: number) => 1_000 + 3 * i + 80 * Math.sin(i / 5);
  const span = 10;
  return Array.from({ length: n }, (_, i) => {
    const c = close(i);
    if (shape === "high") return { time: T0 + i * DAY, open: c - span / 2, high: c, low: c - span, close: c, volume };
    if (shape === "low") return { time: T0 + i * DAY, open: c + span / 2, high: c + span, low: c, close: c, volume };
    const o = i > 0 ? close(i - 1) : c;
    return { time: T0 + i * DAY, open: o, high: Math.max(o, c) + span / 2, low: Math.min(o, c) - span / 2, close: c, volume };
  });
}
const entries = (bars: OhlcBar[]) => {
  const s = STRATEGIES.IDX_PULLBACK.prepare(bars);
  return bars.map((_, i) => i).filter((i) => s.entry(i));
};

describe("chaikinMoneyFlow", () => {
  it("close di high = +1, di low = −1, volume nol = null, warmup = period − 1", () => {
    const up = chaikinMoneyFlow(series(30, "high"), 20);
    expect(up[18]).toBeNull();
    expect(up[19]).toBeCloseTo(1, 9);
    expect(chaikinMoneyFlow(series(30, "low"), 20)[29]).toBeCloseTo(-1, 9);
    expect(chaikinMoneyFlow(series(30, "high", 0), 20).every((x) => x === null)).toBe(true);
  });

  it("hanya memakai bar s.d. i (bar berikutnya tidak mengubah nilai)", () => {
    const bars = series(40);
    const full = chaikinMoneyFlow(bars, 20);
    const cut = chaikinMoneyFlow(bars.slice(0, 31), 20);
    expect(cut[30]).toBe(full[30]);
  });
});

describe("IDX_PULLBACK", () => {
  const bars = series(260, "high");
  const found = entries(bars);

  it("terdaftar di STRATEGIES dengan warmup 50 dan maxBars 25", () => {
    const s = STRATEGIES.IDX_PULLBACK.prepare(bars);
    expect(STRATEGIES.IDX_PULLBACK.label).toBe("IDX Pullback & Akumulasi");
    expect(s.warmup).toBe(PB_WARMUP);
    expect(PB_WARMUP).toBe(50);
    expect(s.maxBars).toBe(PB_MAX_BARS);
    expect(PB_MAX_BARS).toBe(25);
  });

  it("menemukan pantulan pullback dan tiap sinyal memenuhi semua aturan", () => {
    expect(found.length).toBeGreaterThan(0);
    const c = bars.map((b) => b.close);
    const s50 = sma(c, 50);
    const e20 = ema(c, 20);
    const r = rsi(c, 14);
    const cmf = chaikinMoneyFlow(bars, 20);
    for (const i of found) {
      expect(i).toBeGreaterThanOrEqual(50);
      expect(c[i] > s50[i]! || e20[i]! >= s50[i]! * 0.985).toBe(true);
      expect(Math.min(r[i - 3]!, r[i - 2]!, r[i - 1]!)).toBeLessThan(45);
      expect(r[i]!).toBeGreaterThan(r[i - 1]!);
      expect(c[i]).toBeGreaterThan(c[i - 1]);
      expect(cmf[i]!).toBeGreaterThan(0);
    }
  });

  it("tanpa look-ahead: sinyal di bar i sama walau bar setelah i diubah/dibuang", () => {
    for (const i of found) {
      const truncated = bars.slice(0, i + 1);
      expect(STRATEGIES.IDX_PULLBACK.prepare(truncated).entry(i)).toBe(true);
      const crashed = bars.map((b, k) => (k > i ? { ...b, open: b.open * 0.5, high: b.high * 0.5, low: b.low * 0.4, close: b.close * 0.45 } : b));
      expect(STRATEGIES.IDX_PULLBACK.prepare(crashed).entry(i)).toBe(true);
    }
    const all = STRATEGIES.IDX_PULLBACK.prepare(bars);
    for (let i = 0; i < bars.length; i++) expect(all.entry(i)).toBe(STRATEGIES.IDX_PULLBACK.prepare(bars.slice(0, i + 1)).entry(i));
  });

  it("warmup: tidak ada sinyal sebelum bar 50 walau pola terpenuhi", () => {
    // Geser pola ke depan: data 45 bar tidak pernah memberi sinyal.
    expect(entries(series(50))).toEqual([]);
    expect(found.every((i) => i >= 50)).toBe(true);
  });

  it("filter CMF: distribusi memblokir, akumulasi lolos, volume nol tidak memblokir", () => {
    const acc = entries(series(260, "high"));
    const dist = entries(series(260, "low"));
    const noVol = entries(series(260, "high", 0));
    expect(acc.length).toBeGreaterThan(0);
    expect(dist).toEqual([]);
    expect(noVol).toEqual(acc); // aturan lain hanya memakai close
  });

  it("levels: SL = entry − 1,75×ATR14[i], TP = entry + 3×ATR14[i]; exit saat RSI > 72", () => {
    const s = STRATEGIES.IDX_PULLBACK.prepare(bars);
    const a = atr(bars, 14);
    const i = found[0];
    expect(s.levels!(i, 2_000)).toEqual({ stopLoss: 2_000 - PB_SL_ATR * a[i]!, takeProfit: 2_000 + PB_TP_ATR * a[i]! });
    const r = rsi(bars.map((b) => b.close), 14);
    for (let k = 0; k < bars.length; k++) expect(s.exit(k)).toBe((r[k] ?? 0) > PB_RSI_EXIT);
    expect(bars.some((_, k) => s.exit(k))).toBe(true);
  });

  it("backtest: entry di open bar berikutnya, exit lewat SL/TP/RSI/waktu, maks. 25 bar", () => {
    const res = runBacktest(bars, { ...defaultConfig("IDX", "IDX_PULLBACK"), sizing: "equity", initialCapital: 100_000_000 });
    const a = atr(bars, 14);
    expect(res.trades.length).toBeGreaterThan(0);
    for (const t of res.trades) {
      const sig = t.entryIndex - 1;
      expect(found).toContain(sig);
      expect(t.entryPrice).toBe(bars[t.entryIndex].open);
      expect(t.stopLoss).toBeCloseTo(t.entryPrice - 1.75 * a[sig]!, 9);
      expect(t.takeProfit).toBeCloseTo(t.entryPrice + 3 * a[sig]!, 9);
      expect(["SL", "TP", "SIGNAL", "TIME", "END"]).toContain(t.exitReason);
      expect(t.barsHeld).toBeLessThanOrEqual(PB_MAX_BARS);
      if (t.exitReason === "TP") expect(t.exitPrice).toBeGreaterThanOrEqual(t.takeProfit!);
      if (t.exitReason === "SL") expect(t.exitPrice).toBeLessThanOrEqual(t.stopLoss!);
    }
  });

  it("SL dan TP benar-benar tersentuh pada skenario buatan", () => {
    const i = found[0];
    const a = atr(bars, 14)[i]!;
    const entryOpen = bars[i + 1].open;
    const make = (move: number) =>
      bars.slice(0, i + 2).concat([{ time: bars[i + 1].time + DAY, open: entryOpen, high: entryOpen + Math.max(0, move), low: entryOpen + Math.min(0, move), close: entryOpen + move, volume: 1_000 }]);
    const cfg = { ...defaultConfig("IDX", "IDX_PULLBACK" as const), sizing: "equity" as const, initialCapital: 100_000_000 };
    const tp = runBacktest(make(3.2 * a), cfg).trades.find((t) => t.entryIndex === i + 1)!;
    expect(tp.exitReason).toBe("TP");
    expect(tp.exitPrice).toBeCloseTo(entryOpen + 3 * a, 9);
    const sl = runBacktest(make(-1.9 * a), cfg).trades.find((t) => t.entryIndex === i + 1)!;
    expect(sl.exitReason).toBe("SL");
    expect(sl.exitPrice).toBeCloseTo(entryOpen - 1.75 * a, 9);
  });
});
