import type { OhlcBar } from "@/data/types";
import type { DataPoint } from "./types";

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

/**
 * Level Fibonacci retracement untuk tarikan dari titik A (klik pertama) ke B (klik kedua).
 * Level 0 = harga B, level 1 = harga A (konvensi retracement).
 */
export function fibLevels(a: DataPoint, b: DataPoint) {
  return FIB_LEVELS.map((level) => ({ level, price: b.price + (a.price - b.price) * level }));
}

/** Indeks bar untuk waktu tertentu (exact atau terdekat; di luar data diekstrapolasi). */
export function barIndexAt(bars: readonly OhlcBar[], time: number): number {
  if (bars.length === 0) return 0;
  const step = bars.length > 1 ? bars[bars.length - 1].time - bars[bars.length - 2].time : 86_400;
  if (time > bars[bars.length - 1].time) return bars.length - 1 + Math.round((time - bars[bars.length - 1].time) / step);
  if (time < bars[0].time) {
    const firstStep = bars.length > 1 ? bars[1].time - bars[0].time : step;
    return Math.round((time - bars[0].time) / firstStep);
  }
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(bars[lo - 1].time - time) < Math.abs(bars[lo].time - time)) return lo - 1;
  return lo;
}

/** Waktu untuk indeks logis (di luar data diekstrapolasi dengan jarak bar terakhir). */
export function timeAtIndex(bars: readonly OhlcBar[], index: number): number {
  if (bars.length === 0) return 0;
  if (index >= 0 && index < bars.length) return bars[index].time;
  const step = bars.length > 1 ? bars[bars.length - 1].time - bars[bars.length - 2].time : 86_400;
  if (index >= bars.length) return bars[bars.length - 1].time + (index - (bars.length - 1)) * step;
  const firstStep = bars.length > 1 ? bars[1].time - bars[0].time : step;
  return bars[0].time + index * firstStep;
}

/** Statistik kotak ukur (Price Range / Measure). */
export function measure(bars: readonly OhlcBar[], a: DataPoint, b: DataPoint) {
  const delta = b.price - a.price;
  return {
    delta,
    pct: a.price !== 0 ? (delta / a.price) * 100 : 0,
    bars: barIndexAt(bars, b.time) - barIndexAt(bars, a.time),
  };
}

/** Weak magnet: snap harga ke O/H/L/C terdekat dari bar di waktu tsb. */
export function snapToOhlc(bars: readonly OhlcBar[], p: DataPoint): DataPoint {
  const i = barIndexAt(bars, p.time);
  const bar = bars[i];
  if (!bar) return p;
  const candidates = [bar.open, bar.high, bar.low, bar.close];
  const price = candidates.reduce((best, v) => (Math.abs(v - p.price) < Math.abs(best - p.price) ? v : best), candidates[0]);
  return { time: bar.time, price };
}
