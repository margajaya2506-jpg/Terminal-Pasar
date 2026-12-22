import { describe, expect, it } from "vitest";
import { calculatePositionSize, defaultFees, netPnl } from "../positionSizing";

describe("calculatePositionSize", () => {
  it("IDX: lot 100 lembar, anggaran risiko 1%, fee 0,15%/0,25% masuk hitungan", () => {
    // Modal 100 jt, risiko 1% = 1 jt. Entry 1.000, SL 950: rugi/lembar = 50 + 1,5 + 2,375 = 53,875 → 18.561 lembar → 185 lot.
    const r = calculatePositionSize({ capital: 100_000_000, entry: 1_000, stopLoss: 950, target1: 1_100, target2: 1_200, market: "IDX" });
    expect(r.side).toBe("LONG");
    expect(r.maxRiskBudget).toBe(1_000_000);
    expect(r.qty).toBe(18_500);
    expect(r.lots).toBe(185);
    expect(r.qty % 100).toBe(0);
    expect(r.cappedByCapital).toBe(false);
    expect(r.positionCost).toBeCloseTo(18_500 * 1_000 * 1.0015, 2);
    expect(r.capitalUsagePct).toBeCloseTo((18_527_750 / 100_000_000) * 100, 2);
    // SL: 18.500 × (950 − 1.000) − fee beli 27.750 − fee jual 18.500×950×0,25% = 43.937,5
    expect(r.estNetLossSL).toBeCloseTo(-925_000 - 27_750 - 43_937.5, 2);
    expect(Math.abs(r.estNetLossSL)).toBeLessThanOrEqual(r.maxRiskBudget);
    expect(r.estNetProfitTP1).toBeCloseTo(1_850_000 - 27_750 - 18_500 * 1_100 * 0.0025, 2);
    expect(r.estNetProfitTP2).toBeCloseTo(3_700_000 - 27_750 - 18_500 * 1_200 * 0.0025, 2);
    expect(r.warning).toBeNull();
  });

  it("dibatasi saldo bila ukuran berbasis risiko melebihi modal", () => {
    // SL sangat dekat → ukuran risiko jauh melebihi saldo.
    const r = calculatePositionSize({ capital: 10_000_000, riskPct: 2, entry: 1_000, stopLoss: 995, target1: 1_020, market: "IDX" });
    expect(r.cappedByCapital).toBe(true);
    expect(r.qty).toBe(9_900); // 10 jt / (1.000 × 1,0015) = 9.985 → 99 lot
    expect(r.positionCost).toBeLessThanOrEqual(10_000_000);
    expect(r.warning).toMatch(/dibatasi/);
    expect(r.estNetProfitTP2).toBeNull();
  });

  it("US & crypto: fee 0,1%/0,1%, unit utuh untuk US dan pecahan untuk crypto", () => {
    expect(defaultFees("US")).toEqual({ buyFeePct: 0.1, sellFeePct: 0.1 });
    const us = calculatePositionSize({ capital: 10_000, entry: 100, stopLoss: 98, target1: 104, market: "US" });
    expect(Number.isInteger(us.qty)).toBe(true);
    expect(us.lots).toBeNull();
    expect(us.estNetLossSL).toBeCloseTo(netPnl("LONG", us.qty, 100, 98, 0.1, 0.1), 2);
    expect(us.estNetLossSL).toBeGreaterThanOrEqual(-100);
    const btc = calculatePositionSize({ capital: 10_000, entry: 60_000, stopLoss: 58_800, target1: 63_000, market: "CRYPTO" });
    expect(btc.qty).toBeGreaterThan(0);
    expect(btc.qty).toBeLessThan(1);
    expect(Number((btc.qty / 0.0001).toFixed(6)) % 1).toBe(0);
  });

  it("SHORT: SL di atas Entry, profit saat harga turun", () => {
    const r = calculatePositionSize({ capital: 10_000, entry: 100, stopLoss: 102, target1: 96, target2: 94, market: "US" });
    expect(r.side).toBe("SHORT");
    expect(r.estNetLossSL).toBeLessThan(0);
    expect(r.estNetProfitTP1).toBeGreaterThan(0);
    expect(r.estNetProfitTP2!).toBeGreaterThan(r.estNetProfitTP1);
  });

  it("edge case: SL = Entry, arah berlawanan, saldo kurang dari 1 lot BEI", () => {
    expect(calculatePositionSize({ capital: 1e8, entry: 1_000, stopLoss: 1_000, target1: 1_100, market: "IDX" }).warning).toMatch(/sama dengan Entry/);
    const opposite = calculatePositionSize({ capital: 1e8, entry: 1_000, stopLoss: 950, target1: 900, market: "IDX" });
    expect(opposite.qty).toBe(0);
    expect(opposite.warning).toMatch(/berlawanan/);
    const poor = calculatePositionSize({ capital: 50_000, entry: 1_000, stopLoss: 950, target1: 1_100, market: "IDX" });
    expect(poor.qty).toBe(0);
    expect(poor.lots).toBe(0);
    expect(poor.warning).toMatch(/1 lot BEI/);
    const tinyRisk = calculatePositionSize({ capital: 1_000_000, riskPct: 0.1, entry: 1_000, stopLoss: 900, target1: 1_200, market: "IDX" });
    expect(tinyRisk.qty).toBe(0);
    expect(tinyRisk.warning).toMatch(/terlalu kecil/);
    expect(calculatePositionSize({ capital: 0, entry: 1, stopLoss: 0.9, target1: 1.2, market: "US" }).warning).toMatch(/Modal/);
  });
});
