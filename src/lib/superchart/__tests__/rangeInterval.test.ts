import { describe, expect, it } from "vitest";
import { CHART_INTERVALS } from "@/data/mockMarketData";
import {
  INTERVAL_DEFAULT_RANGE,
  RANGE_DEFAULT_INTERVAL,
  SUPERCHART_RANGES,
  applyIntervalChange,
  applyRangePreset,
  barCount,
  isCompatible,
  isIntraday,
} from "../rangeInterval";

const NOW = Date.UTC(2026, 11, 21, 10, 0, 0);

describe("konversi range ↔ interval Superchart", () => {
  it.each([
    ["1D", "5m"],
    ["5D", "15m"],
    ["1M", "1H"],
    ["3M", "1D"],
    ["6M", "1D"],
    ["YTD", "1D"],
    ["1Y", "1D"],
    ["5Y", "1W"],
    ["ALL", "1W"],
  ] as const)("preset %s → interval %s", (range, iv) => {
    expect(applyRangePreset(range)).toEqual({ range, interval: iv });
  });

  it("semua preset menghasilkan jumlah bar yang wajar", () => {
    for (const r of SUPERCHART_RANGES.filter((r) => r !== "ALL" && r !== "YTD")) {
      expect(isCompatible(RANGE_DEFAULT_INTERVAL[r], r, NOW), r).toBe(true);
    }
  });

  it("ganti interval: range dipertahankan jika cocok", () => {
    expect(applyIntervalChange("4H", "3M", NOW)).toEqual({ interval: "4H", range: "3M" });
    expect(applyIntervalChange("1D", "6M", NOW)).toEqual({ interval: "1D", range: "6M" });
  });

  it("ganti interval: range diganti default jika terlalu banyak/sedikit bar", () => {
    expect(applyIntervalChange("1m", "1Y", NOW)).toEqual({ interval: "1m", range: INTERVAL_DEFAULT_RANGE["1m"] });
    expect(applyIntervalChange("1W", "1M", NOW)).toEqual({ interval: "1W", range: "5Y" });
    expect(barCount("1W", "1M", NOW)).toBeLessThan(20);
    expect(applyIntervalChange("1W", "3M", NOW)).toEqual({ interval: "1W", range: "5Y" });
  });

  it("setiap interval punya range default yang cocok", () => {
    for (const iv of CHART_INTERVALS) expect(isCompatible(iv, INTERVAL_DEFAULT_RANGE[iv], NOW), iv).toBe(true);
  });

  it("intraday vs harian", () => {
    expect(isIntraday("4H")).toBe(true);
    expect(isIntraday("1D")).toBe(false);
    expect(isIntraday("1W")).toBe(false);
  });
});
