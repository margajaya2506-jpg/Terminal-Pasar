import { assetKey } from "@/data/assetRegistry";
import type { AssetMeta, LiveQuote, OhlcBar } from "@/data/types";
import { mapWithConcurrency } from "../concurrency";
import { getJson, toNumber, type FetchLike } from "../http";

export const YAHOO_BASE_URL = "https://query1.finance.yahoo.com";

/** Maksimal request paralel ke Yahoo agar tidak memicu HTTP 429. */
export const YAHOO_MAX_CONCURRENCY = 6;
/** Timeout satu batch quote Yahoo (semua simbol scope). */
export const YAHOO_BATCH_TIMEOUT_MS = 12_000;

/** Bagian dari respons `GET /v8/finance/chart/{symbol}` yang dipakai. */
export interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        regularMarketVolume?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketTime?: number;
        gmtoffset?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }> | null;
    error?: { code?: string; description?: string } | null;
  };
}

export function yahooChartUrl(providerSymbol: string, range: string, interval: string) {
  const p = new URLSearchParams({ range, interval, includePrePost: "false" });
  return `${YAHOO_BASE_URL}/v8/finance/chart/${encodeURIComponent(providerSymbol)}?${p.toString()}`;
}

/** Normalisasi OHLCV; baris dengan nilai null (hari libur/halt) dibuang. */
export function normalizeYahooOhlc(json: YahooChartResponse): OhlcBar[] {
  const result = json?.chart?.result?.[0];
  const ts = result?.timestamp;
  const q = result?.indicators?.quote?.[0];
  if (!Array.isArray(ts) || !q) return [];
  const bars: OhlcBar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const open = toNumber(q.open?.[i]);
    const high = toNumber(q.high?.[i]);
    const low = toNumber(q.low?.[i]);
    const close = toNumber(q.close?.[i]);
    if (open === null || high === null || low === null || close === null) continue;
    bars.push({ time: ts[i], open, high, low, close, volume: toNumber(q.volume?.[i]) ?? 0 });
  }
  return bars;
}

/**
 * Ubah respons chart (range=5d, interval=1d) menjadi `LiveQuote`.
 * prevClose: `meta.previousClose`, atau close harian sebelum sesi terakhir.
 */
export function normalizeYahooQuote(json: YahooChartResponse, meta: AssetMeta): LiveQuote | null {
  const result = json?.chart?.result?.[0];
  if (!result?.meta) return null;
  const m = result.meta;
  const bars = normalizeYahooOhlc(json);
  const last = toNumber(m.regularMarketPrice) ?? bars.at(-1)?.close ?? null;
  if (last === null || last <= 0) return null;

  let prevClose = toNumber(m.previousClose);
  if (prevClose === null && bars.length > 0) {
    const off = m.gmtoffset ?? 0;
    const day = (t: number) => Math.floor((t + off) / 86_400);
    const marketTime = m.regularMarketTime ?? bars.at(-1)!.time;
    const lastBar = bars.at(-1)!;
    prevClose = day(lastBar.time) === day(marketTime) ? (bars.at(-2)?.close ?? null) : lastBar.close;
  }
  prevClose ??= toNumber(m.chartPreviousClose);
  if (prevClose === null || prevClose <= 0) return null;

  const change = last - prevClose;
  return {
    key: assetKey(meta.market, meta.symbol),
    last,
    change,
    changePct: (change / prevClose) * 100,
    prevClose,
    volume: toNumber(m.regularMarketVolume) ?? bars.at(-1)?.volume ?? 0,
    high: toNumber(m.regularMarketDayHigh) ?? undefined,
    low: toNumber(m.regularMarketDayLow) ?? undefined,
    asOf: new Date((m.regularMarketTime ?? Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    source: "yahoo",
  };
}

/** Ambil quote banyak simbol secara paralel. Simbol yang gagal dicatat di `failed`. */
export async function fetchYahooQuotes(
  metas: AssetMeta[],
  opts: { fetchImpl: FetchLike; signal: AbortSignal; concurrency?: number },
): Promise<{ quotes: Record<string, LiveQuote>; failed: string[] }> {
  const targets = metas.filter((m) => m.providerSymbol);
  const settled = await mapWithConcurrency(
    targets,
    opts.concurrency ?? YAHOO_MAX_CONCURRENCY,
    async (meta) => {
      const json = await getJson<YahooChartResponse>(
        opts.fetchImpl,
        yahooChartUrl(meta.providerSymbol as string, "5d", "1d"),
        opts.signal,
      );
      const q = normalizeYahooQuote(json, meta);
      if (!q) throw new Error(`Invalid Yahoo payload for ${meta.providerSymbol}`);
      return q;
    },
    opts.signal,
  );
  const quotes: Record<string, LiveQuote> = {};
  const failed: string[] = [];
  settled.forEach((r, i) => {
    const key = assetKey(targets[i].market, targets[i].symbol);
    if (r.status === "fulfilled") quotes[key] = r.value;
    else failed.push(key);
  });
  return { quotes, failed };
}

export async function fetchYahooOhlc(
  providerSymbol: string,
  range: string,
  interval: string,
  opts: { fetchImpl: FetchLike; signal: AbortSignal },
): Promise<OhlcBar[]> {
  const json = await getJson<YahooChartResponse>(opts.fetchImpl, yahooChartUrl(providerSymbol, range, interval), opts.signal);
  if (json?.chart?.error) throw new Error(json.chart.error.description ?? "Yahoo chart error");
  return normalizeYahooOhlc(json);
}

/** Gabungkan bar ke bucket lebih besar (mis. 60m → 4H). */
export function aggregateBars(bars: OhlcBar[], bucketSeconds: number): OhlcBar[] {
  const out: OhlcBar[] = [];
  for (const b of bars) {
    const t = Math.floor(b.time / bucketSeconds) * bucketSeconds;
    const cur = out.at(-1);
    if (cur && cur.time === t) {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.volume += b.volume;
    } else {
      out.push({ ...b, time: t });
    }
  }
  return out;
}
