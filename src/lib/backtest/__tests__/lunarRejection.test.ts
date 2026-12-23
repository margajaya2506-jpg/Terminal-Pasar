import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, sma } from "@/lib/ta/indicators";
import { isNearMoonPhase } from "@/lib/quant/lunarCycle";
import { compareAllStrategies, defaultConfig, runBacktest } from "../engine";
import { LR_MAX_BARS, LR_MOON_WINDOW_DAYS, LR_SL_ATR, LR_SMA_TOLERANCE, LR_TP_ATR, LR_WARMUP, STRATEGIES, STRATEGY_LIST } from "../strategies";

const DAY = 86_400;
const T0 = Date.parse("2024-01-01T00:00:00Z") / 1000;
/**
 * Bar harian (tiap hari kalender, seperti crypto). Di jendela New Moon candle dibuat rejection bullish
 * (close di atas, lower wick panjang); di luar itu candle bearish kecil, sehingga sinyal hanya muncul dekat New Moon.
 */
function series(n: number, slope: number): OhlcBar[] {
  return Array.from({ length: n }, (_, i) => {
    const t = T0 + i * DAY;
    const mid = 1_000 + slope * i + 15 * Math.sin(i / 9);
    if (isNearMoonPhase(t, "NEW_MOON", LR_MOON_WINDOW_DAYS)) return { time: t, open: mid - 2, high: mid + 4, low: mid - 12, close: mid + 3, volume: 100 };
    return { time: t, open: mid + 2, high: mid + 4, low: mid - 4, close: mid - 2, volume: 100 };
  });
}
const cfg = () => ({ ...defaultConfig("CRYPTO", "LUNAR_REJECTION" as const), sizing: "equity" as const, initialCapital: 100_000 });
const sig = (bars: OhlcBar[]) => {
  const s = STRATEGIES.LUNAR_REJECTION.prepare(bars);
  const idx = bars.map((_, i) => i);
  return { s, entries: idx.filter((i) => s.entry(i)), exits: idx.filter((i) => s.exit(i)) };
};

describe("LUNAR_REJECTION (Moon Phase + Rejection)", () => {
  const bars = series(400, 1.2);
  const { s, entries, exits } = sig(bars);

  it("STRATEGY_LIST berisi strategi LUNAR_REJECTION (v1.5: 8 strategi) termasuk LUNAR_REJECTION dengan parameter spesifikasi", () => {
    expect(STRATEGY_LIST).toHaveLength(8);
    expect(STRATEGY_LIST.map((x) => x.id)).toContain("LUNAR_REJECTION");
    expect(STRATEGIES.LUNAR_REJECTION.label).toBe("Moon Phase + Rejection");
    expect([LR_WARMUP, LR_MOON_WINDOW_DAYS, LR_SL_ATR, LR_TP_ATR, LR_MAX_BARS, LR_SMA_TOLERANCE]).toEqual([50, 1.5, 1.5, 3.0, 16, 0.95]);
    expect(s.warmup).toBe(50);
    expect(s.maxBars).toBe(16);
  });

  it("entry hanya di jendela New Moon, rejection bullish, dan close > 95% SMA 50", () => {
    expect(entries.length).toBeGreaterThan(5);
    const s50 = sma(bars.map((b) => b.close), 50);
    for (const i of entries) {
      const b = bars[i];
      expect(i).toBeGreaterThanOrEqual(50);
      expect(isNearMoonPhase(b.time, "NEW_MOON", 1.5)).toBe(true);
      const range = b.high - b.low;
      expect(range > 0 && b.close > b.open).toBe(true);
      expect((b.close - b.low) / range >= 0.6 || Math.min(b.open, b.close) - b.low >= b.close - b.open).toBe(true);
      expect(b.close).toBeGreaterThan(s50[i]! * 0.95);
    }
    // candle bearish di jendela New Moon tidak memicu entry
    const bearishNm = bars.map((b, i) => (isNearMoonPhase(b.time, "NEW_MOON", 1.5) ? { ...b, open: b.close + 5, high: b.close + 6 } : bars[i]));
    expect(sig(bearishNm).entries).toEqual([]);
  });

  it("exit tepat di jendela Full Moon", () => {
    expect(exits.length).toBeGreaterThan(5);
    for (let i = 0; i < bars.length; i++) expect(s.exit(i)).toBe(isNearMoonPhase(bars[i].time, "FULL_MOON", 1.5));
  });

  it("filter tren: downtrend tajam (close < 95% SMA 50) tidak entry", () => {
    const down = series(400, -6);
    const { entries: e } = sig(down);
    const s50 = sma(down.map((b) => b.close), 50);
    for (const i of e) expect(down[i].close).toBeGreaterThan(s50[i]! * 0.95);
    expect(e.length).toBeLessThan(entries.length);
  });

  it("tanpa look-ahead: sinyal di bar i sama dengan prepare(bars[0..i])", () => {
    for (let i = 0; i < bars.length; i += 3) {
      const cut = STRATEGIES.LUNAR_REJECTION.prepare(bars.slice(0, i + 1));
      expect(cut.entry(i)).toBe(s.entry(i));
      expect(cut.exit(i)).toBe(s.exit(i));
    }
  });

  it("backtest deterministik: entry di open bar berikutnya, SL −1,5×ATR, TP +3×ATR, maks. 16 bar", () => {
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
      expect(t.barsHeld).toBeLessThanOrEqual(16);
      if (t.exitReason === "SIGNAL") expect(isNearMoonPhase(bars[t.exitIndex - 1].time, "FULL_MOON", 1.5)).toBe(true);
    }
  });

  it("ikut compareAllStrategies (8 baris sejak v1.5)", () => {
    const rows = compareAllStrategies(bars, { ...defaultConfig("CRYPTO"), sizing: "equity", initialCapital: 100_000 });
    expect(rows).toHaveLength(8);
    const row = rows.find((r) => r.strategyId === "LUNAR_REJECTION")!;
    expect(row.name).toBe("Moon Phase + Rejection");
    expect(row.result).toEqual(runBacktest(bars, { ...defaultConfig("CRYPTO"), sizing: "equity", initialCapital: 100_000, strategyId: "LUNAR_REJECTION" }));
  });
});
