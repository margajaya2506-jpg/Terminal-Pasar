import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { dssBressert } from "../indicators";
import { DEFAULT_FAVORITE_INDICATORS, INDICATOR_MAP, computeIndicator } from "../catalog";
import { CHART_STORE_VERSION, migrateChartState } from "@/store/useChartStore";

const T0 = 1_700_000_000;
const ohlc = (i: number, h: number, l: number, c: number): OhlcBar => ({ time: T0 + i * 86_400, open: c, high: h, low: l, close: c, volume: 100 });
const wave = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const c = 100 + 15 * Math.sin(i / 6) + i * 0.1;
    return ohlc(i, c + 1, c - 1, c);
  });

describe("dssBressert", () => {
  it("hitungan manual dengan periode kecil (stoch 2, smooth 1, signal 1)", () => {
    // raw stoch(2): i1 (c=12, hh=13, ll=9) = 75; i2 (c=10, hh=13, ll=9) = 25; i3 (c=14, hh=15, ll=9) = 83,33
    const bars = [ohlc(0, 11, 9, 10), ohlc(1, 13, 11, 12), ohlc(2, 12, 9, 10), ohlc(3, 15, 13, 14)];
    const r = dssBressert(bars, 2, 1, 1);
    // EMA(1) = identitas → MIT = raw; DSS = stoch(2) dari MIT: i2 = (25−25)/(75−25) = 0, i3 = (83,33−25)/(83,33−25) = 100
    expect(r.dss[0]).toBeNull();
    expect(r.dss[1]).toBeNull();
    expect(r.dss[2]).toBeCloseTo(0, 9);
    expect(r.dss[3]).toBeCloseTo(100, 9);
    expect(r.signal).toEqual(r.dss);
  });

  it("periode default 13/8/3: warmup, rentang 0–100, dan rentang datar = 50", () => {
    const bars = wave(150);
    const { dss, signal } = dssBressert(bars);
    expect(dss.findIndex((v) => v !== null)).toBe(12 + 7 + 12 + 7); // 38
    expect(signal.findIndex((v) => v !== null)).toBe(40);
    for (const v of [...dss, ...signal]) if (v !== null) expect(v >= 0 && v <= 100).toBe(true);
    const flat = Array.from({ length: 60 }, (_, i) => ohlc(i, 50, 50, 50));
    expect(dssBressert(flat).dss.at(-1)).toBe(50);
  });

  it("tanpa look-ahead: nilai di bar i sama dengan hitungan dari bars[0..i]", () => {
    const bars = wave(120);
    const full = dssBressert(bars);
    for (const i of [40, 61, 90, 119]) {
      const cut = dssBressert(bars.slice(0, i + 1));
      expect(cut.dss[i]).toBe(full.dss[i]);
      expect(cut.signal[i]).toBe(full.signal[i]);
    }
  });

  it("katalog: DSS di pane sendiri, 2 garis, referensi 80/20, masuk favorit default", () => {
    expect(INDICATOR_MAP.dss).toMatchObject({ name: "DSS Bressert (13, 8, 3)", short: "DSS", category: "technicals", kind: "indicators", pane: "dss", available: true });
    const out = computeIndicator("dss", wave(150))!;
    expect(out.pane).toBe("dss");
    expect(out.lines.map((l) => [l.label, l.color])).toEqual([
      ["DSS", "#38bdf8"],
      ["Signal", "#fb923c"],
    ]);
    expect(out.levels).toEqual([80, 20]);
    expect(DEFAULT_FAVORITE_INDICATORS).toContain("dss");
  });

  it("migrasi store: favorit lama mendapat DSS sekali, pilihan pengguna dipertahankan", () => {
    // v1.5: versi 3 (migrasi lanjutan juga menambah field SMC, jadi cukup cek favorit)
    expect(CHART_STORE_VERSION).toBe(3);
    expect(migrateChartState({ favoriteIndicators: ["rsi14"] }, 0)).toMatchObject({ favoriteIndicators: ["rsi14", "dss"] });
    expect(migrateChartState({ favoriteIndicators: ["dss", "macd"] }, 0)).toMatchObject({ favoriteIndicators: ["dss", "macd"] });
    expect(migrateChartState({ favoriteIndicators: ["rsi14"] }, 1)).toMatchObject({ favoriteIndicators: ["rsi14"] });
    expect(migrateChartState(null, 0)).toBeNull();
  });
});
