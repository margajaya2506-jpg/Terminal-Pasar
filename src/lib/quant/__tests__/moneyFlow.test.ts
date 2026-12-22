import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { avgTurnover, cmf, computeMoneyFlow, moneyFlowMultiplier, obv, obvDivergence, obvTrend, vsaSignal } from "../moneyFlow";

const DAY = 86_400;
const bar = (i: number, o: number, h: number, l: number, c: number, v = 1_000): OhlcBar => ({ time: 1_790_000_000 + i * DAY, open: o, high: h, low: l, close: c, volume: v });
/** n bar datar di harga p, volume v, close di tengah range. */
const flat = (n: number, p = 100, v = 1_000) => Array.from({ length: n }, (_, i) => bar(i, p, p + 1, p - 1, p, v));

describe("CMF20", () => {
  it("multiplier: close di high = +1, di low = −1, tengah = 0, candle tanpa range = 0", () => {
    expect(moneyFlowMultiplier(bar(0, 10, 12, 8, 12))).toBe(1);
    expect(moneyFlowMultiplier(bar(0, 10, 12, 8, 8))).toBe(-1);
    expect(moneyFlowMultiplier(bar(0, 10, 12, 8, 10))).toBe(0);
    expect(moneyFlowMultiplier(bar(0, 10, 10, 10, 10))).toBe(0);
  });
  it("rentang −1…+1, tertimbang volume, null bila bar < 20 atau volume 0", () => {
    const allHigh = Array.from({ length: 20 }, (_, i) => bar(i, 10, 12, 8, 12));
    expect(cmf(allHigh)).toBe(1);
    const mixed = [...Array.from({ length: 10 }, (_, i) => bar(i, 10, 12, 8, 12, 3_000)), ...Array.from({ length: 10 }, (_, i) => bar(10 + i, 10, 12, 8, 8, 1_000))];
    expect(cmf(mixed)).toBeCloseTo((30_000 - 10_000) / 40_000, 10);
    expect(cmf(flat(19))).toBeNull();
    expect(cmf(flat(20, 100, 0))).toBeNull();
  });
});

describe("OBV & divergensi", () => {
  it("OBV kumulatif dan tren 20 bar", () => {
    expect(obv([bar(0, 1, 1, 1, 10, 5), bar(1, 1, 1, 1, 11, 7), bar(2, 1, 1, 1, 9, 3), bar(3, 1, 1, 1, 9, 4)])).toEqual([0, 7, 4, 4]);
    const up = Array.from({ length: 25 }, (_, i) => bar(i, 100 + i, 101 + i, 99 + i, 100 + i));
    expect(obvTrend(up)).toBe("UP");
    expect(obvTrend(up.map((b, i) => ({ ...b, close: 100 - i })))).toBe("DOWN");
    expect(obvTrend(flat(25))).toBe("FLAT");
  });
  it("bullish: harga turun/datar + OBV naik; bearish: harga naik + OBV turun", () => {
    expect(obvDivergence(-3, "UP")).toBe("BULLISH");
    expect(obvDivergence(0.5, "UP")).toBe("BULLISH");
    expect(obvDivergence(5, "UP")).toBe("NONE");
    expect(obvDivergence(4, "DOWN")).toBe("BEARISH");
    expect(obvDivergence(-4, "DOWN")).toBe("NONE");
    // Harga turun pelan, tapi hari naik bervolume besar → OBV naik.
    const bars: OhlcBar[] = [bar(0, 100, 101, 99, 100)];
    for (let i = 1; i <= 24; i++) {
      const up = i % 2 === 0;
      const c = up ? bars[i - 1].close + 1 : bars[i - 1].close - 1.4;
      bars.push(bar(i, bars[i - 1].close, c + 1, c - 1, c, up ? 5_000 : 1_000));
    }
    const mf = computeMoneyFlow(bars)!;
    expect(mf.priceChange20Pct).toBeLessThan(0);
    expect(mf.obvTrend).toBe("UP");
    expect(mf.obvDivergence).toBe("BULLISH");
  });
});

describe("VSA", () => {
  const base = flat(20, 100, 1_000);
  it("volume tinggi + close di 1/3 atas → Stopping Volume / akumulasi", () => {
    const r = vsaSignal([...base, bar(20, 98, 101, 95, 100.5, 2_000)]);
    expect(r.signal).toBe("STOPPING_VOLUME");
    expect(r.relVol).toBe(2);
  });
  it("volume tinggi + close di 1/3 bawah atau upper wick panjang → Buying Climax / distribusi", () => {
    expect(vsaSignal([...base, bar(20, 100, 102, 95, 96, 1_600)]).signal).toBe("BUYING_CLIMAX");
    expect(vsaSignal([...base, bar(20, 100, 110, 99, 102, 1_800)]).signal).toBe("BUYING_CLIMAX");
  });
  it("volume tipis (< 0,65×): bar naik = No Demand, bar turun = No Supply; normal = NONE", () => {
    expect(vsaSignal([...base, bar(20, 100, 101.5, 99.8, 101, 500)]).signal).toBe("NO_DEMAND");
    expect(vsaSignal([...base, bar(20, 100, 100.2, 98.5, 99, 500)]).signal).toBe("NO_SUPPLY");
    expect(vsaSignal([...base, bar(20, 100, 101, 99, 100.2, 1_100)]).signal).toBe("NONE");
  });
});

describe("computeMoneyFlow", () => {
  it("turnover = rata-rata close × volume 20 bar; status & skor", () => {
    const bars = Array.from({ length: 30 }, (_, i) => bar(i, 1_000, 1_020, 990, 1_015, 5_000_000 + i * 1_000));
    expect(avgTurnover(bars)).toBeCloseTo(1_015 * (5_000_000 + 19_500), 0);
    const mf = computeMoneyFlow(bars)!;
    expect(mf.avgDailyTurnover).toBe(Math.round(1_015 * 5_019_500));
    expect(mf.cmf20).toBeGreaterThan(0.5);
    expect(mf.status).toBe("AKUMULASI");
    expect(mf.score).toBeGreaterThanOrEqual(60);
    expect(mf.reasons[0]).toMatch(/CMF20 \+/);
  });
  it("tekanan jual + OBV turun + climax → DISTRIBUSI", () => {
    const bars: OhlcBar[] = Array.from({ length: 25 }, (_, i) => bar(i, 200 - i, 201 - i, 195 - i, 195.5 - i, 1_000));
    bars.push(bar(25, 175, 178, 168, 169, 3_000));
    const mf = computeMoneyFlow(bars)!;
    expect(mf.cmf20).toBeLessThan(-0.5);
    expect(mf.obvTrend).toBe("DOWN");
    expect(mf.vsaSignal).toBe("BUYING_CLIMAX");
    expect(mf.status).toBe("DISTRIBUSI");
    expect(mf.score).toBeLessThanOrEqual(25);
  });
  it("bar kurang dari 21 → null", () => {
    expect(computeMoneyFlow(flat(20))).toBeNull();
  });
});

describe("integrasi QuantRun", () => {
  it("runQuant menyertakan moneyFlow dan araArb", async () => {
    const { runQuant } = await import("../engine");
    const bars = Array.from({ length: 80 }, (_, i) => bar(i, 1_000 + i * 3, 1_010 + i * 3, 990 + i * 3, 1_005 + i * 3, 3_000_000));
    const run = runQuant(bars, { market: "IDX", symbol: "TEST", decimals: 0 })!;
    expect(run.moneyFlow).toEqual(computeMoneyFlow(bars));
    expect(run.moneyFlow!.avgDailyTurnover).toBeGreaterThan(2e9);
    expect(run.araArb).toEqual({ hasRecentAraArb: false, events: [] });
  });
});
