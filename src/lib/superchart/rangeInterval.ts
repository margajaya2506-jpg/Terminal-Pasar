import type { ChartInterval, OhlcRange } from "@/data/types";
import { INTERVAL_SECONDS, rangeSeconds } from "@/lib/market/intervals";

/** Preset range di footer Superchart (urut tampil). */
export const SUPERCHART_RANGES: OhlcRange[] = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"];

export const RANGE_LABEL: Record<OhlcRange, string> = {
  "1D": "1D", "5D": "5D", "1M": "1M", "3M": "3M", "6M": "6M", YTD: "YTD", "1Y": "1Y", "5Y": "5Y", ALL: "All",
};

/** Interval wajar saat preset range diklik. */
export const RANGE_DEFAULT_INTERVAL: Record<OhlcRange, ChartInterval> = {
  "1D": "5m",
  "5D": "15m",
  "1M": "1H",
  "3M": "1D",
  "6M": "1D",
  YTD: "1D",
  "1Y": "1D",
  "5Y": "1W",
  ALL: "1W",
};

/**
 * Range default per interval (dipakai saat chart dibuka & saat interval diganti dan range lama tidak cocok).
 * Sengaja lebar supaya chart intraday langsung terisi penuh; histori lebih lama dimuat otomatis saat digeser ke kiri.
 */
export const INTERVAL_DEFAULT_RANGE: Record<ChartInterval, OhlcRange> = {
  "1m": "5D",
  "5m": "1M",
  "15m": "1M",
  "30m": "1M",
  "1H": "6M",
  "4H": "1Y",
  "1D": "1Y",
  "1W": "5Y",
};

/** Batas jumlah bar yang masih masuk akal untuk satu chart (range lama dipertahankan bila masuk rentang ini). */
export const MIN_BARS = 20;
export const MAX_BARS = 10_000;

export function barCount(interval: ChartInterval, range: OhlcRange, nowMs = Date.now()) {
  return rangeSeconds(range, nowMs) / INTERVAL_SECONDS[interval];
}

export function isCompatible(interval: ChartInterval, range: OhlcRange, nowMs = Date.now()) {
  const n = barCount(interval, range, nowMs);
  return n >= MIN_BARS && n <= MAX_BARS;
}

/** Klik preset range → range baru + interval default yang wajar. */
export function applyRangePreset(range: OhlcRange): { range: OhlcRange; interval: ChartInterval } {
  return { range, interval: RANGE_DEFAULT_INTERVAL[range] };
}

/** Ganti interval → pertahankan range jika masih cocok, selain itu pakai range default interval tsb. */
export function applyIntervalChange(
  interval: ChartInterval,
  currentRange: OhlcRange,
  nowMs = Date.now(),
): { range: OhlcRange; interval: ChartInterval } {
  return { interval, range: isCompatible(interval, currentRange, nowMs) ? currentRange : INTERVAL_DEFAULT_RANGE[interval] };
}

/** Interval intraday (dipakai VWAP reset harian, format waktu). */
export function isIntraday(interval: ChartInterval) {
  return INTERVAL_SECONDS[interval] < 86_400;
}
