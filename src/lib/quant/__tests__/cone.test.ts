import { describe, expect, it } from "vitest";
import { CONE_STEPS, computeCone, periodsPerYearFor } from "../cone";
import { DAY, barsFromCloses, trendCloses } from "./fixtures";

describe("probability cone 20 bar", () => {
  const bars = barsFromCloses(trendCloses(150, 0.1, 100, 1.5));
  const cone = computeCone(bars)!;

  it("20 titik ke kanan bar terakhir dengan jarak 1 hari", () => {
    expect(cone.points).toHaveLength(CONE_STEPS);
    const last = bars[bars.length - 1];
    cone.points.forEach((p, i) => {
      expect(p.step).toBe(i + 1);
      expect(p.time).toBe(last.time + (i + 1) * DAY);
    });
  });

  it("monoton: p95 > p84 > p50 > p16 > p05 di setiap langkah", () => {
    for (const p of cone.points) {
      expect(p.p95).toBeGreaterThan(p.p84);
      expect(p.p84).toBeGreaterThan(p.p50);
      expect(p.p50).toBeGreaterThan(p.p16);
      expect(p.p16).toBeGreaterThan(p.p05);
    }
  });

  it("kerucut melebar seiring waktu (√t)", () => {
    const width = (i: number) => cone.points[i].p95 - cone.points[i].p05;
    for (let i = 1; i < cone.points.length; i++) expect(width(i)).toBeGreaterThan(width(i - 1));
    const ratio = Math.log(cone.points[19].p84 / cone.points[19].p50) / Math.log(cone.points[0].p84 / cone.points[0].p50);
    expect(ratio).toBeCloseTo(Math.sqrt(20), 6);
  });

  it("ringkasan persen konsisten dengan titik ke-20", () => {
    const last = bars[bars.length - 1].close;
    const end = cone.points[19];
    expect(cone.summary.up1s).toBeCloseTo((end.p84 / last - 1) * 100, 1);
    expect(cone.summary.down1s).toBeCloseTo((end.p16 / last - 1) * 100, 1);
    expect(cone.summary.up1s).toBeGreaterThan(0);
    expect(cone.summary.down1s).toBeLessThan(0);
    expect(cone.lookback).toBe(120);
  });

  it("drift diredam & dibatasi ±30%/tahun", () => {
    const rocket = computeCone(barsFromCloses(trendCloses(150, 3, 100, 0)))!;
    expect(rocket.driftAnnual).toBe(0.3);
  });

  it("bar terlalu sedikit → null; harga datar → sigma 0 dan semua persentil sama", () => {
    expect(computeCone(barsFromCloses(trendCloses(20, 0.1)))).toBeNull();
    const flat = computeCone(barsFromCloses(Array(60).fill(50)))!;
    expect(flat.sigma).toBe(0);
    expect(flat.points[19].p95).toBe(50);
  });

  it("periode per tahun: harian 252, mingguan 52", () => {
    expect(periodsPerYearFor(DAY)).toBe(252);
    expect(periodsPerYearFor(7 * DAY)).toBe(52);
    expect(periodsPerYearFor(3600)).toBeCloseTo(1638, 0);
  });
});
