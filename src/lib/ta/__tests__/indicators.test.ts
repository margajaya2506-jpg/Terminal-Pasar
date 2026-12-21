import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, atrBands, bollinger, ema, macd, rsi, sma, toLinePoints, trueRange, vwap } from "../indicators";
import { INDICATOR_CATALOG, computeIndicator } from "../catalog";

const bar = (i: number, close: number, extra: Partial<OhlcBar> = {}): OhlcBar => ({
  time: 1_700_000_000 + i * 86_400,
  open: close,
  high: close,
  low: close,
  close,
  volume: 100,
  ...extra,
});
const fromCloses = (closes: number[]) => closes.map((c, i) => bar(i, c));
const round = (v: number | null, d = 6) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

describe("SMA", () => {
  it("menghitung rata-rata bergerak dengan warm-up null", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it("bar lebih sedikit dari periode → semua null", () => {
    expect(sma([1, 2], 5)).toEqual([null, null]);
    expect(sma([], 3)).toEqual([]);
  });
  it("periode tidak valid ditolak", () => {
    expect(() => sma([1, 2, 3], 0)).toThrow(RangeError);
    expect(() => sma([1, 2, 3], 2.5)).toThrow(RangeError);
  });
});

describe("EMA", () => {
  it("dibuka dengan SMA lalu smoothing α = 2/(n+1)", () => {
    // n=3, α=0.5: seed=(2+4+6)/3=4 → 8*0.5+4*0.5=6 → 10*0.5+6*0.5=8
    expect(ema([2, 4, 6, 8, 10], 3)).toEqual([null, null, 4, 6, 8]);
  });
  it("harga datar → EMA sama dengan harga", () => {
    expect(ema([5, 5, 5, 5, 5], 2).slice(1)).toEqual([5, 5, 5, 5]);
  });
  it("melewati null di input (untuk signal MACD)", () => {
    expect(ema([null, null, 2, 4, 6], 2)).toEqual([null, null, null, 3, 5]);
  });
});

describe("Bollinger Bands", () => {
  it("SMA ± 2σ populasi", () => {
    const b = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
    // mean = 5, σ populasi = 2
    expect(b.middle[7]).toBe(5);
    expect(b.upper[7]).toBe(9);
    expect(b.lower[7]).toBe(1);
    expect(b.upper.slice(0, 7).every((v) => v === null)).toBe(true);
  });
  it("harga datar → pita menyempit ke harga", () => {
    const b = bollinger(Array(25).fill(10), 20, 2);
    expect(b.upper[24]).toBe(10);
    expect(b.lower[24]).toBe(10);
  });
});

describe("ATR & ATR Bands", () => {
  it("true range memakai close sebelumnya untuk gap", () => {
    const bars = [bar(0, 10, { high: 11, low: 9 }), bar(1, 14, { high: 15, low: 13 })];
    expect(trueRange(bars)).toEqual([2, 5]);
  });
  it("ATR Wilder", () => {
    const bars = [0, 1, 2, 3].map((i) => bar(i, 10, { high: 11, low: 9 }));
    expect(atr(bars, 2)).toEqual([null, 2, 2, 2]);
    expect(atr(bars.slice(0, 1), 2)).toEqual([null]);
  });
  it("ATR Bands = EMA ± mult × ATR", () => {
    const bars = Array.from({ length: 30 }, (_, i) => bar(i, 100, { high: 101, low: 99 }));
    const b = atrBands(bars, 20, 14, 2);
    expect(b.middle[29]).toBe(100);
    expect(b.upper[29]).toBe(104);
    expect(b.lower[29]).toBe(96);
    expect(b.upper[18]).toBeNull();
  });
});

describe("VWAP", () => {
  it("harga tipikal tertimbang volume, kumulatif", () => {
    const bars = [bar(0, 10, { high: 12, low: 8, volume: 100 }), bar(1, 20, { high: 22, low: 18, volume: 300 })];
    // tp: 10, 20 → (10*100 + 20*300)/400 = 17.5
    expect(vwap(bars)).toEqual([10, 17.5]);
  });
  it("volume nol → null sampai ada volume", () => {
    const bars = [bar(0, 10, { volume: 0 }), bar(1, 12, { volume: 50 })];
    expect(vwap(bars)).toEqual([null, 12]);
  });
  it("reset harian untuk intraday", () => {
    const t0 = Date.UTC(2026, 11, 18, 22) / 1000;
    const bars = [
      { time: t0, open: 10, high: 10, low: 10, close: 10, volume: 100 },
      { time: t0 + 3600 * 3, open: 20, high: 20, low: 20, close: 20, volume: 100 }, // hari berikutnya (UTC)
    ];
    expect(vwap(bars, { resetDaily: true })).toEqual([10, 20]);
    expect(vwap(bars)).toEqual([10, 15]);
  });
});

describe("RSI", () => {
  it("bar lebih sedikit dari periode+1 → semua null", () => {
    expect(rsi([1, 2, 3], 14)).toEqual([null, null, null]);
  });
  it("harga datar → 50, hanya naik → 100, hanya turun → 0", () => {
    expect(rsi(Array(20).fill(10), 14)[19]).toBe(50);
    expect(rsi(Array.from({ length: 20 }, (_, i) => i + 1), 14)[19]).toBe(100);
    expect(rsi(Array.from({ length: 20 }, (_, i) => 100 - i), 14)[19]).toBe(0);
  });
  it("cocok dengan contoh Wilder (RSI 14 ≈ 70.53)", () => {
    const closes = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28];
    const r = rsi(closes, 14);
    expect(r[13]).toBeNull();
    expect(round(r[14], 2)).toBeCloseTo(70.46, 0);
  });
  it("selalu dalam 0–100", () => {
    const closes = Array.from({ length: 200 }, (_, i) => 100 + Math.sin(i / 3) * 10 + (i % 7));
    for (const v of rsi(closes, 14)) if (v !== null) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(100);
  });
});

describe("MACD", () => {
  it("warm-up: MACD muncul di bar ke-26, signal di bar ke-34", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const m = macd(closes);
    expect(m.macd[24]).toBeNull();
    expect(m.macd[25]).not.toBeNull();
    expect(m.signal[32]).toBeNull();
    expect(m.signal[33]).not.toBeNull();
    expect(m.histogram[33]).toBeCloseTo((m.macd[33] as number) - (m.signal[33] as number), 10);
  });
  it("tren naik konstan → MACD positif; datar → 0", () => {
    const up = macd(Array.from({ length: 60 }, (_, i) => 100 + i));
    expect(up.macd[59]).toBeGreaterThan(0);
    const flat = macd(Array(60).fill(50));
    expect(flat.macd[59]).toBe(0);
    expect(flat.signal[59]).toBe(0);
    expect(flat.histogram[59]).toBe(0);
  });
  it("bar terlalu sedikit → semua null", () => {
    const m = macd([1, 2, 3]);
    expect([...m.macd, ...m.signal, ...m.histogram].every((v) => v === null)).toBe(true);
  });
  it("fast ≥ slow ditolak", () => {
    expect(() => macd([1, 2, 3], 26, 12)).toThrow(RangeError);
  });
});

describe("helper chart", () => {
  it("toLinePoints membuang null dan memakai waktu bar", () => {
    const bars = fromCloses([1, 2, 3]);
    expect(toLinePoints(bars, [null, 5, 6])).toEqual([
      { time: bars[1].time, value: 5 },
      { time: bars[2].time, value: 6 },
    ]);
  });
  it("semua indikator teknikal yang tersedia bisa dihitung", () => {
    const bars = Array.from({ length: 250 }, (_, i) => bar(i, 100 + Math.sin(i / 5) * 5, { high: 106, low: 94, volume: 1000 + i }));
    for (const def of INDICATOR_CATALOG.filter((d) => d.available && !d.feature)) {
      const out = computeIndicator(def.id, bars);
      expect(out, def.id).not.toBeNull();
      expect(out!.pane).toBe(def.pane);
      expect(out!.lines.every((l) => l.points.length > 0)).toBe(true);
    }
    expect(computeIndicator("pe", bars)).toBeNull();
    // Fitur Quant (Cone, Auto Setup) tersedia tetapi digambar terpisah, bukan sebagai garis indikator.
    expect(INDICATOR_CATALOG.filter((d) => d.feature).map((d) => [d.id, d.available, d.phase])).toEqual([
      ["kqAutoSetup", true, undefined],
      ["kqCone", true, undefined],
    ]);
    expect(INDICATOR_CATALOG.some((d) => d.phase === "Fase 5")).toBe(false);
    expect(computeIndicator("rsi14", bars)!.levels).toEqual([70, 30]);
  });
});
