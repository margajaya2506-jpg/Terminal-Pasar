import { describe, expect, it } from "vitest";
import { idxTickSize, roundToTick } from "../ticks";
import {
  ML_PROB_MAX,
  ML_PROB_MIN,
  PRIOR_RATE,
  backtestHorizons,
  calibrateWinProb,
  computeLevels,
  expectedR,
  riskRewardOf,
  simulateBarriers,
} from "../tripleBarrier";
import { barsFromCloses } from "./fixtures";

describe("fraksi harga BEI", () => {
  it.each([
    [150, 1],
    [199, 1],
    [200, 2],
    [499, 2],
    [500, 5],
    [1995, 5],
    [2000, 10],
    [4990, 10],
    [5000, 25],
    [9850, 25],
  ])("harga %d → tick %d", (p, t) => expect(idxTickSize(p)).toBe(t));

  it("pembulatan ke tick valid, termasuk di batas fraksi", () => {
    expect(roundToTick(4412.5, "IDX", 0)).toBe(4410);
    expect(roundToTick(4273.75, "IDX", 0)).toBe(4270);
    expect(roundToTick(4998, "IDX", 0)).toBe(5000);
    expect(roundToTick(9862, "IDX", 0)).toBe(9850);
    expect(roundToTick(9863, "IDX", 0)).toBe(9875);
    expect(roundToTick(1.00499, "FX", 4)).toBe(1.005);
    expect(roundToTick(186.555, "US", 2)).toBe(186.56);
    for (const p of [123.4, 321.7, 777.7, 3333.3, 7777.7]) {
      const r = roundToTick(p, "IDX", 0);
      expect(r % idxTickSize(r)).toBe(0);
    }
  });
});

describe("level triple-barrier", () => {
  it("LONG: entry = close, TP = +2.5×ATR, SL = −1.25×ATR (tick BEI)", () => {
    expect(computeLevels("LONG", 9850, 200, "IDX", 0)).toEqual({ entry: 9850, target1: 10350, stopLoss: 9600 });
    expect(computeLevels("LONG", 4321, 37, "IDX", 0)).toEqual({ entry: 4320, target1: 4410, stopLoss: 4270 });
  });

  it("SHORT: arah terbalik", () => {
    expect(computeLevels("SHORT", 100, 4, "US", 2)).toEqual({ entry: 100, target1: 90, stopLoss: 105 });
  });

  it("ATR sangat kecil tetap memberi SL/TP minimal 1 tick", () => {
    const lv = computeLevels("LONG", 68, 0.1, "IDX", 0);
    expect(lv.entry).toBe(68);
    expect(lv.target1).toBe(69);
    expect(lv.stopLoss).toBe(67);
  });

  it("risk:reward & expected R", () => {
    expect(riskRewardOf({ entry: 100, target1: 110, stopLoss: 95 })).toBe(2);
    expect(expectedR(0.5, 2)).toBe(0.5);
    expect(expectedR(1 / 3, 2)).toBeCloseTo(0, 10);
    expect(expectedR(0.25, 2)).toBeCloseTo(-0.25, 10);
  });
});

describe("simulasi barrier", () => {
  const rising = barsFromCloses(Array.from({ length: 80 }, (_, i) => 100 * 1.02 ** i), 0.5);
  const flat = barsFromCloses(Array(80).fill(100), 1);

  it("deret naik terus: semua LONG menang, semua SHORT kalah", () => {
    const l = simulateBarriers(rising, "LONG");
    expect(l.samples).toBeGreaterThan(40);
    expect(l.baseRate).toBe(1);
    const s = simulateBarriers(rising, "SHORT");
    expect(s.wins).toBe(0);
    expect(s.losses).toBe(s.samples);
  });

  it("deret datar: tidak ada barrier tersentuh → timeout; jendela belum lengkap tidak dihitung", () => {
    const r = simulateBarriers(flat, "LONG");
    expect(r.wins + r.losses).toBe(0);
    expect(r.timeouts).toBe(r.samples);
    // ATR mulai di bar 13; sampel lengkap = bar 13..59 (60 + 20 = 80)
    expect(r.samples).toBe(80 - 20 - 13);
    expect(r.baseRate).toBe(0);
  });

  it("probabilitas terkalibrasi: shrinkage ke prior & batas 0.20–0.82", () => {
    expect(calibrateWinProb({ samples: 0, wins: 0, losses: 0, timeouts: 0, baseRate: 0 }, 50)).toBeCloseTo(PRIOR_RATE, 10);
    expect(calibrateWinProb({ samples: 1000, wins: 1000, losses: 0, timeouts: 0, baseRate: 1 }, 100)).toBe(ML_PROB_MAX);
    expect(calibrateWinProb({ samples: 1000, wins: 0, losses: 1000, timeouts: 0, baseRate: 0 }, 0)).toBe(ML_PROB_MIN);
    const hi = calibrateWinProb({ samples: 100, wins: 45, losses: 55, timeouts: 0, baseRate: 0.45 }, 80);
    const lo = calibrateWinProb({ samples: 100, wins: 45, losses: 55, timeouts: 0, baseRate: 0.45 }, 20);
    expect(hi).toBeGreaterThan(lo);
  });
});

describe("backtest horizons", () => {
  it("deret naik 1%/bar tanpa drawdown: win 100%, return sesuai, sampel = n − h", () => {
    const closes = Array.from({ length: 200 }, (_, i) => 100 * 1.01 ** i);
    const bars = barsFromCloses(closes, 0).map((b) => ({ ...b, low: b.close, open: b.close }));
    const bt = backtestHorizons(bars, "LONG");
    expect(bt.map((b) => b.horizon)).toEqual(["1W", "1M", "3M", "6M"]);
    expect(bt.map((b) => b.samples)).toEqual([195, 179, 137, 74]);
    expect(bt.every((b) => b.winRate === 1)).toBe(true);
    expect(bt[0].avgReturnPct).toBeCloseTo((1.01 ** 5 - 1) * 100, 1);
    expect(bt[1].avgReturnPct).toBeCloseTo((1.01 ** 21 - 1) * 100, 1);
    expect(bt.every((b) => b.maxDrawdownPct === 0)).toBe(true);
  });

  it("SHORT di deret naik: win 0%, return negatif, drawdown negatif", () => {
    const bars = barsFromCloses(Array.from({ length: 100 }, (_, i) => 100 + i), 0);
    const bt = backtestHorizons(bars, "SHORT");
    expect(bt[0].winRate).toBe(0);
    expect(bt[0].avgReturnPct).toBeLessThan(0);
    expect(bt[0].maxDrawdownPct).toBeLessThan(0);
  });

  it("histori lebih pendek dari horizon → 0 sampel", () => {
    const bt = backtestHorizons(barsFromCloses(Array(50).fill(100)), "LONG");
    expect(bt.find((b) => b.horizon === "3M")!.samples).toBe(0);
    expect(bt.find((b) => b.horizon === "6M")!.samples).toBe(0);
  });
});
