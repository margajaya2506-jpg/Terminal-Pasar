import type { OhlcBar } from "@/data/types";

export const DAY = 86_400;
export const T0 = Date.UTC(2025, 0, 1) / 1000;

/** Bangun bar harian dari deret close; high/low = close ± spread%. */
export function barsFromCloses(closes: number[], spreadPct = 1, volume: number | ((i: number) => number) = 1_000_000): OhlcBar[] {
  return closes.map((c, i) => {
    const prev = i > 0 ? closes[i - 1] : c;
    const s = (c * spreadPct) / 100;
    return {
      time: T0 + i * DAY,
      open: prev,
      high: Math.max(prev, c) + s,
      low: Math.min(prev, c) - s,
      close: c,
      volume: typeof volume === "function" ? volume(i) : volume,
    };
  });
}

/** Deret geometris dengan noise deterministik kecil (gelombang sinus). */
export function trendCloses(n: number, dailyPct: number, start = 100, wiggle = 0.6) {
  return Array.from({ length: n }, (_, i) => start * (1 + dailyPct / 100) ** i * (1 + (Math.sin(i * 1.7) * wiggle) / 100));
}

export const linear = (from: number, to: number, steps: number) =>
  Array.from({ length: steps }, (_, i) => from + ((to - from) * (i + 1)) / steps);
