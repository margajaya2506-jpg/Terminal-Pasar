import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, dssBressert, ema, sma } from "@/lib/ta/indicators";
import { compareAllStrategies, defaultConfig, runBacktest } from "../engine";
import { CD_MAX_BARS, CD_SL_ATR, CD_TP_ATR, CD_WARMUP, STRATEGIES } from "../strategies";

const DAY = 86_400;
const T0 = 1_790_000_000;
/** Siklus 45 bar di atas tren naik ringan (pantulan siklus yang sehat). */
function cycles(n: number, slope = 0.15, amp = 12, period = 45): OhlcBar[] {
  const close = (i: number) => 200 + slope * i + amp * Math.sin((2 * Math.PI * i) / period);
  return Array.from({ length: n }, (_, i) => {
    const c = close(i);
    const o = i > 0 ? close(i - 1) : c;
    return { time: T0 + i * DAY, open: o, high: Math.max(o, c) + 0.6, low: Math.min(o, c) - 0.6, close: c, volume: 1_000 };
  });
}
const signals = (bars: OhlcBar[]) => {
  const s = STRATEGIES.CYCLE_DSS.prepare(bars);
  return { s, entries: bars.map((_, i) => i).filter((i) => s.entry(i)), exits: bars.map((_, i) => i).filter((i) => s.exit(i)) };
};
const cfg = () => ({ ...defaultConfig("IDX", "CYCLE_DSS" as const), sizing: "equity" as const, initialCapital: 100_000_000 });

describe("CYCLE_DSS", () => {
  const bars = cycles(400);
  const { s, entries, exits } = signals(bars);
  const c = bars.map((b) => b.close);
  const { dss, signal } = dssBressert(bars, 13, 8, 3);

  it("terdaftar dengan label, warmup 50, maxBars 55, dan ikut Bandingkan Semua", () => {
    expect(STRATEGIES.CYCLE_DSS.label).toBe("Cycle DSS Bressert");
    expect(s.warmup).toBe(CD_WARMUP);
    expect(CD_WARMUP).toBe(50);
    expect(s.maxBars).toBe(CD_MAX_BARS);
    expect(CD_MAX_BARS).toBe(55);
    expect(compareAllStrategies(bars, cfg()).some((r) => r.strategyId === "CYCLE_DSS")).toBe(true);
  });

  it("entry: DSS memotong ke atas signal setelah oversold, close naik, tren tidak rusak", () => {
    expect(entries.length).toBeGreaterThan(3);
    const s50 = sma(c, 50);
    const e21 = ema(c, 21);
    for (const i of entries) {
      expect(i).toBeGreaterThanOrEqual(50);
      expect(dss[i - 1]! <= signal[i - 1]! && dss[i]! > signal[i]!).toBe(true);
      expect(Math.min(dss[i - 3]!, dss[i - 2]!, dss[i - 1]!, dss[i]!)).toBeLessThan(30);
      expect(c[i]).toBeGreaterThan(c[i - 1]);
      expect(c[i] > s50[i]! * 0.92 || e21[i]! >= s50[i]! * 0.95).toBe(true);
    }
  });

  it("exit: DSS memotong ke bawah signal dari overbought (> 75)", () => {
    expect(exits.length).toBeGreaterThan(3);
    for (const i of exits) {
      expect(dss[i - 1]! >= signal[i - 1]! && dss[i]! < signal[i]!).toBe(true);
      expect(Math.max(dss[i - 2]!, dss[i - 1]!, dss[i]!)).toBeGreaterThan(75);
    }
  });

  it("tanpa look-ahead dan tanpa sinyal sebelum warmup", () => {
    for (let i = 0; i < bars.length; i += 7) {
      const cut = STRATEGIES.CYCLE_DSS.prepare(bars.slice(0, i + 1));
      expect(cut.entry(i)).toBe(s.entry(i));
      expect(cut.exit(i)).toBe(s.exit(i));
    }
    for (const i of entries) expect(STRATEGIES.CYCLE_DSS.prepare(bars.slice(0, i + 1)).entry(i)).toBe(true);
    expect(signals(cycles(50)).entries).toEqual([]);
  });

  it("filter tren: pisau jatuh parah tidak dibeli", () => {
    const crash = cycles(400, -0.6, 12);
    const { entries: e } = signals(crash);
    const cc = crash.map((b) => b.close);
    const s50 = sma(cc, 50);
    const e21 = ema(cc, 21);
    for (const i of e) expect(cc[i] > s50[i]! * 0.92 || e21[i]! >= s50[i]! * 0.95).toBe(true);
    expect(e.length).toBeLessThan(entries.length);
  });

  it("levels: SL = entry − 2×ATR14[i], TP = entry + 4×ATR14[i]", () => {
    const a = atr(bars, 14);
    const i = entries[0];
    expect(s.levels!(i, 300)).toEqual({ stopLoss: 300 - CD_SL_ATR * a[i]!, takeProfit: 300 + CD_TP_ATR * a[i]! });
  });

  it("backtest: entry di open bar berikutnya, exit lewat sinyal/SL/TP/waktu, maks. 55 bar", () => {
    const res = runBacktest(bars, cfg());
    const a = atr(bars, 14);
    expect(res.trades.length).toBeGreaterThan(0);
    for (const t of res.trades) {
      const sig = t.entryIndex - 1;
      expect(entries).toContain(sig);
      expect(t.entryPrice).toBe(bars[t.entryIndex].open);
      expect(t.stopLoss).toBeCloseTo(t.entryPrice - 2 * a[sig]!, 9);
      expect(t.takeProfit).toBeCloseTo(t.entryPrice + 4 * a[sig]!, 9);
      expect(t.barsHeld).toBeLessThanOrEqual(CD_MAX_BARS);
      if (t.exitReason === "SIGNAL") expect(exits).toContain(t.exitIndex - 1);
    }
  });

  it("SL dan TP tersentuh pada skenario buatan", () => {
    const i = entries[0];
    const a = atr(bars, 14)[i]!;
    const open = bars[i + 1].open;
    const make = (move: number) => bars.slice(0, i + 2).concat([{ time: bars[i + 1].time + DAY, open, high: open + Math.max(0, move), low: open + Math.min(0, move), close: open + move, volume: 1_000 }]);
    const tp = runBacktest(make(4.2 * a), cfg()).trades.find((t) => t.entryIndex === i + 1)!;
    expect(tp).toMatchObject({ exitReason: "TP" });
    expect(tp.exitPrice).toBeCloseTo(open + 4 * a, 9);
    const sl = runBacktest(make(-2.1 * a), cfg()).trades.find((t) => t.entryIndex === i + 1)!;
    expect(sl).toMatchObject({ exitReason: "SL" });
    expect(sl.exitPrice).toBeCloseTo(open - 2 * a, 9);
  });
});
