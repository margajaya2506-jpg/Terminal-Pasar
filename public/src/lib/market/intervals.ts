import type { ChartInterval, OhlcRange } from "@/data/types";

const MIN = 60;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const INTERVAL_SECONDS: Record<ChartInterval, number> = {
  "1m": MIN,
  "5m": 5 * MIN,
  "15m": 15 * MIN,
  "30m": 30 * MIN,
  "1H": HOUR,
  "4H": 4 * HOUR,
  "1D": DAY,
  "1W": 7 * DAY,
};

/** Durasi rentang (detik). YTD dihitung dari 1 Jan tahun berjalan (UTC). */
export function rangeSeconds(range: OhlcRange, nowMs: number): number {
  switch (range) {
    case "1D": return DAY;
    case "5D": return 5 * DAY;
    case "1M": return 30 * DAY;
    case "3M": return 91 * DAY;
    case "6M": return 182 * DAY;
    case "YTD": {
      const now = new Date(nowMs);
      return Math.max(DAY, Math.floor((nowMs - Date.UTC(now.getUTCFullYear(), 0, 1)) / 1000));
    }
    case "1Y": return 365 * DAY;
    case "5Y": return 5 * 365 * DAY;
    case "ALL": return 20 * 365 * DAY;
  }
}

/* ---------------- Binance ---------------- */

export const BINANCE_INTERVAL: Record<ChartInterval, string> = {
  "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1h", "4H": "4h", "1D": "1d", "1W": "1w",
};

export const BINANCE_MAX_LIMIT = 1000;

/** Jumlah candle per batch saat memuat histori lama Binance (`endTime`). */
export const BINANCE_HISTORY_LIMIT = BINANCE_MAX_LIMIT;

export function binanceLimit(interval: ChartInterval, range: OhlcRange, nowMs: number) {
  return Math.min(BINANCE_MAX_LIMIT, Math.max(1, Math.ceil(rangeSeconds(range, nowMs) / INTERVAL_SECONDS[interval])));
}

/* ---------------- Yahoo ---------------- */

/** 4H tidak didukung Yahoo: ambil 60m lalu diagregasi. */
export const YAHOO_INTERVAL: Record<ChartInterval, string> = {
  "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "60m", "4H": "60m", "1D": "1d", "1W": "1wk",
};

export const YAHOO_RANGE: Record<OhlcRange, string> = {
  "1D": "1d", "5D": "5d", "1M": "1mo", "3M": "3mo", "6M": "6mo", "YTD": "ytd", "1Y": "1y", "5Y": "5y", "ALL": "max",
};

const RANGE_ORDER: OhlcRange[] = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"];
/** Urutan naik range saat histori dimuat ke kiri (YTD dilewati karena panjangnya berubah sepanjang tahun). */
export const HISTORY_RANGE_STEPS: OhlcRange[] = ["1D", "5D", "1M", "3M", "6M", "1Y", "5Y", "ALL"];

/** Batas histori intraday Yahoo: 1m ≈ 7 hari, 5–30m ≈ 60 hari, 60m ≈ 730 hari. */
const YAHOO_MAX_RANGE: Partial<Record<ChartInterval, OhlcRange>> = {
  "1m": "5D",
  "5m": "1M",
  "15m": "1M",
  "30m": "1M",
  "1H": "1Y",
  "4H": "1Y",
};

/** Range terpanjang yang dilayani Yahoo untuk interval ini (`ALL` untuk 1D/1W). */
export function yahooMaxRange(interval: ChartInterval): OhlcRange {
  return YAHOO_MAX_RANGE[interval] ?? "ALL";
}

/**
 * Range satu tingkat lebih panjang untuk auto-load histori Yahoo; `null` bila sudah mentok batas interval ini.
 * YTD diperlakukan sebagai 6M (langkah berikutnya 1Y).
 */
export function nextHistoryRange(interval: ChartInterval, current: OhlcRange): OhlcRange | null {
  const from = HISTORY_RANGE_STEPS.indexOf(current === "YTD" ? "6M" : current);
  const max = HISTORY_RANGE_STEPS.indexOf(yahooMaxRange(interval));
  const next = from + 1;
  return next <= max && next < HISTORY_RANGE_STEPS.length ? HISTORY_RANGE_STEPS[next] : null;
}

export function clampYahooRange(interval: ChartInterval, range: OhlcRange): OhlcRange {
  const max = YAHOO_MAX_RANGE[interval];
  if (!max) return range;
  // YTD bisa lebih panjang dari 1M; perlakukan sebagai >= 6M untuk intraday pendek.
  if (range === "YTD") return RANGE_ORDER.indexOf(max) >= RANGE_ORDER.indexOf("1Y") ? "YTD" : max;
  return RANGE_ORDER.indexOf(range) > RANGE_ORDER.indexOf(max) ? max : range;
}
