import { assetKey } from "@/data/assetRegistry";
import type { AssetMeta, LiveQuote, OhlcBar } from "@/data/types";
import { getJson, toNumber, type FetchLike } from "../http";

/** Bisa diganti lewat env, mis. `https://data-api.binance.vision` jika server berada di wilayah yang diblokir Binance. */
export const BINANCE_BASE_URL = process.env.BINANCE_BASE_URL || "https://api.binance.com";

/** Bentuk respons `GET /api/v3/ticker/24hr`. Angka dikirim sebagai string. */
export interface BinanceTicker24h {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  openPrice?: string;
  highPrice?: string;
  lowPrice?: string;
  volume?: string;
  closeTime?: number;
}

/** Ubah satu ticker Binance menjadi `LiveQuote`. `null` jika data tidak valid. */
export function normalizeBinanceTicker(raw: BinanceTicker24h, meta: AssetMeta): LiveQuote | null {
  const last = toNumber(raw?.lastPrice);
  const change = toNumber(raw?.priceChange);
  const pct = toNumber(raw?.priceChangePercent);
  if (last === null || last <= 0 || change === null || pct === null) return null;
  return {
    key: assetKey(meta.market, meta.symbol),
    last,
    change,
    changePct: pct,
    prevClose: toNumber(raw.openPrice) ?? last - change,
    volume: toNumber(raw.volume) ?? 0,
    high: toNumber(raw.highPrice) ?? undefined,
    low: toNumber(raw.lowPrice) ?? undefined,
    asOf: new Date(typeof raw.closeTime === "number" ? raw.closeTime : Date.now()).toISOString(),
    source: "binance",
  };
}

export function binanceTickerUrl(symbols: string[]) {
  return `${BINANCE_BASE_URL}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
}

/** Satu request untuk semua simbol crypto. */
export async function fetchBinanceQuotes(
  metas: AssetMeta[],
  opts: { fetchImpl: FetchLike; signal: AbortSignal },
): Promise<Record<string, LiveQuote>> {
  const bySymbol = new Map(metas.filter((m) => m.providerSymbol).map((m) => [m.providerSymbol as string, m]));
  if (bySymbol.size === 0) return {};
  const rows = await getJson<BinanceTicker24h[]>(opts.fetchImpl, binanceTickerUrl([...bySymbol.keys()]), opts.signal);
  if (!Array.isArray(rows)) throw new Error("Unexpected Binance ticker payload");
  const out: Record<string, LiveQuote> = {};
  for (const row of rows) {
    const meta = bySymbol.get(row?.symbol);
    if (!meta) continue;
    const q = normalizeBinanceTicker(row, meta);
    if (q) out[q.key] = q;
  }
  return out;
}

/**
 * Normalisasi `GET /api/v3/klines`.
 * Baris: [openTime(ms), open, high, low, close, volume, closeTime, ...]
 */
export function normalizeBinanceKlines(rows: unknown): OhlcBar[] {
  if (!Array.isArray(rows)) return [];
  const bars: OhlcBar[] = [];
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 6) continue;
    const [t, o, h, l, c, v] = r;
    const time = toNumber(t);
    const open = toNumber(o);
    const high = toNumber(h);
    const low = toNumber(l);
    const close = toNumber(c);
    if (time === null || open === null || high === null || low === null || close === null) continue;
    bars.push({ time: Math.floor(time / 1000), open, high, low, close, volume: toNumber(v) ?? 0 });
  }
  return bars;
}

/** `endTimeMs` opsional: hanya candle dengan open time ≤ nilai ini (untuk memuat histori lama). */
export function binanceKlinesUrl(symbol: string, interval: string, limit: number, endTimeMs?: number) {
  const p = new URLSearchParams({ symbol, interval, limit: String(limit) });
  if (endTimeMs !== undefined) p.set("endTime", String(endTimeMs));
  return `${BINANCE_BASE_URL}/api/v3/klines?${p.toString()}`;
}

export async function fetchBinanceKlines(
  symbol: string,
  interval: string,
  limit: number,
  opts: { fetchImpl: FetchLike; signal: AbortSignal; endTimeMs?: number },
): Promise<OhlcBar[]> {
  const rows = await getJson<unknown>(opts.fetchImpl, binanceKlinesUrl(symbol, interval, limit, opts.endTimeMs), opts.signal);
  return normalizeBinanceKlines(rows);
}
