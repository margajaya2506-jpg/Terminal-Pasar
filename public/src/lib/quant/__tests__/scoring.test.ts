import { describe, expect, it } from "vitest";
import { MIN_SCORING_BARS, computeScores, gradeFromScore, quartileFromScore } from "../scoring";
import { barsFromCloses, trendCloses } from "./fixtures";

describe("scoring", () => {
  const up = computeScores(barsFromCloses(trendCloses(250, 0.35), 0.8, (i) => 1_000_000 + (i % 2 === 0 ? 300_000 : 0)))!;
  const down = computeScores(barsFromCloses(trendCloses(250, -0.35), 0.8, (i) => 1_000_000 + (i % 2 === 1 ? 300_000 : 0)))!;

  it("uptrend: trend & momentum tinggi, bias LONG", () => {
    expect(up.subScores.trend).toBeGreaterThanOrEqual(80);
    expect(up.subScores.momentum).toBeGreaterThanOrEqual(55);
    expect(up.bias).toBe("LONG");
    expect(up.diagnostics.sma200).not.toBeNull();
  });

  it("downtrend: trend & momentum rendah, bias SHORT", () => {
    expect(down.subScores.trend).toBeLessThanOrEqual(20);
    expect(down.subScores.momentum).toBeLessThanOrEqual(45);
    expect(down.bias).toBe("SHORT");
  });

  it("skor komposit uptrend > downtrend, semua sub-skor 0–100", () => {
    expect(up.score).toBeGreaterThan(down.score);
    for (const r of [up, down]) {
      for (const v of Object.values(r.subScores)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      expect(r.grade).toBe(gradeFromScore(r.score));
      expect(r.quartile).toBe(quartileFromScore(r.score));
    }
  });

  it("bar < 30 → null; tepat 30 bar → dihitung dengan nilai netral untuk SMA 200", () => {
    expect(computeScores(barsFromCloses(trendCloses(MIN_SCORING_BARS - 1, 0.3)))).toBeNull();
    const r = computeScores(barsFromCloses(trendCloses(MIN_SCORING_BARS, 0.3)))!;
    expect(r).not.toBeNull();
    expect(r.diagnostics.sma200).toBeNull();
    expect(r.diagnostics.sma50).toBeNull();
  });

  it("volume nol (FX) → liquidity netral 50", () => {
    const r = computeScores(barsFromCloses(trendCloses(120, 0.1), 0.5, 0))!;
    expect(r.subScores.volume).toBe(50);
  });

  it("squeeze: volatilitas menyempit memberi skor lebih tinggi daripada melebar", () => {
    const tight = barsFromCloses([...trendCloses(80, 0, 100, 3), ...trendCloses(40, 0, 100, 0.3)], 0.2);
    const wide = barsFromCloses([...trendCloses(80, 0, 100, 0.3), ...trendCloses(40, 0, 100, 3)], 2);
    expect(computeScores(tight)!.subScores.volatility).toBeGreaterThan(computeScores(wide)!.subScores.volatility);
  });

  it("ambang grade & kuartil", () => {
    expect([95, 90, 89, 84, 80, 78, 75, 72, 70, 65, 60, 58, 55, 50, 49].map(gradeFromScore)).toEqual([
      "A+", "A+", "A", "A", "A-", "A-", "B+", "B+", "B", "B", "B-", "B-", "C+", "C+", "C",
    ]);
    expect([80, 75, 74, 60, 59, 45, 44].map(quartileFromScore)).toEqual([4, 4, 3, 3, 2, 2, 1]);
  });
});
