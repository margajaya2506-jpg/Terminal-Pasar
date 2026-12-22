import { FALLBACK_QUOTES, assetKey } from "@/data/assetRegistry";
import type { ChartInterval, OhlcBar, OhlcRange, OhlcResponse } from "@/data/types";
import { generateFallbackOhlc } from "./fallbackOhlc";
import { DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "./http";
import {
  BINANCE_HISTORY_LIMIT,
  BINANCE_INTERVAL,
  INTERVAL_SECONDS,
  YAHOO_INTERVAL,
  YAHOO_RANGE,
  binanceLimit,
  clampYahooRange,
} from "./intervals";
import { fetchBinanceKlines } from "./providers/binance";
import { aggregateBars, fetchYahooOhlc } from "./providers/yahoo";
import { getCachedQuote } from "./quotesService";
import { decimalsForPrice, resolveAssetMeta } from "./symbols";
import { TTLCache } from "./ttlCache";

export const OHLC_TTL_MS = 45_000;
export const OHLC_FALLBACK_TTL_MS = 15_000;
export const OHLC_HISTORY_TTL_MS = 10 * 60_000;

export interface OhlcServiceDeps {
  fetchImpl?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
  cache?: TTLCache<OhlcResponse>;
}

const g = globalThis as unknown as { __tpOhlcCache?: TTLCache<OhlcResponse> };
const sharedCache = (g.__tpOhlcCache ??= new TTLCache<OhlcResponse>());

export interface OhlcRequest {
  market: string;
  symbol: string;
  interval: ChartInterval;
  range: OhlcRange;
  /**
   * Opsional, khusus Binance: ambil batch candle dengan open time ≤ `endTime` (Unix detik) untuk memuat histori lama.
   * Provider lain → respons kosong `hasMoreHistory: false` (histori Yahoo diperpanjang lewat `range`).
   */
  endTime?: number;
}

/**
 * `null` bila simbol tidak terdaftar dan formatnya tidak valid. Selain itu tidak pernah melempar error.
 * Ticker dinamis (di luar registry) dipetakan otomatis ke Yahoo/Binance; bila provider gagal,
 * responsnya `status: "unavailable"` tanpa bar (tidak ada harga karangan untuk ticker yang tidak dikenal).
 */
export async function getOhlc(req: OhlcRequest, depsIn: OhlcServiceDeps = {}): Promise<OhlcResponse | null> {
  const meta = resolveAssetMeta(req.market, req.symbol);
  if (!meta) return null;
  const fetchImpl = depsIn.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = depsIn.now ?? Date.now;
  const cache = depsIn.cache ?? sharedCache;
  const key = assetKey(meta.market, meta.symbol);
  const cacheKey = `${key}|${req.interval}|${req.range}${req.endTime !== undefined ? `|end:${req.endTime}` : ""}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const base = { key, market: meta.market, symbol: meta.symbol, interval: req.interval, range: req.range };

  if (req.endTime !== undefined) return getOlderBatch(req, req.endTime, meta, { fetchImpl, now, cache, cacheKey, timeoutMs: depsIn.timeoutMs }, base);

  if (meta.providerSymbol) {
    const t = timeoutController(depsIn.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      let bars: OhlcBar[];
      let effectiveRange = req.range;
      if (meta.provider === "binance") {
        const limit = binanceLimit(req.interval, req.range, now());
        bars = await fetchBinanceKlines(meta.providerSymbol, BINANCE_INTERVAL[req.interval], limit, { fetchImpl, signal: t.signal });
      } else {
        effectiveRange = clampYahooRange(req.interval, req.range);
        bars = await fetchYahooOhlc(meta.providerSymbol, YAHOO_RANGE[effectiveRange], YAHOO_INTERVAL[req.interval], {
          fetchImpl,
          signal: t.signal,
        });
        if (req.interval === "4H") bars = aggregateBars(bars, INTERVAL_SECONDS["4H"]);
      }
      if (bars.length > 0) {
        const last = bars[bars.length - 1].close;
        const decimals = meta.dynamic && (meta.market === "CRYPTO" || meta.market === "FX") ? decimalsForPrice(last) : meta.decimals;
        const res: OhlcResponse = {
          ...base,
          effectiveRange,
          status: "live",
          source: meta.provider,
          updatedAt: new Date(now()).toISOString(),
          bars,
          decimals,
        };
        cache.set(cacheKey, res, OHLC_TTL_MS);
        return res;
      }
    } catch {
      /* lanjut ke fallback */
    } finally {
      t.done();
    }
  }

  if (meta.dynamic || !FALLBACK_QUOTES[key]) {
    const res: OhlcResponse = {
      ...base,
      effectiveRange: req.range,
      status: "unavailable",
      source: "mock",
      updatedAt: new Date(now()).toISOString(),
      bars: [],
      decimals: meta.decimals,
    };
    cache.set(cacheKey, res, OHLC_FALLBACK_TTL_MS);
    return res;
  }

  const quote = getCachedQuote(key) ?? FALLBACK_QUOTES[key];
  const res: OhlcResponse = {
    ...base,
    effectiveRange: req.range,
    status: "mock",
    source: "mock",
    updatedAt: new Date(now()).toISOString(),
    bars: generateFallbackOhlc({
      key,
      market: meta.market,
      decimals: meta.decimals,
      last: quote.last,
      dailyVolume: FALLBACK_QUOTES[key].volume,
      interval: req.interval,
      range: req.range,
      nowMs: now(),
    }),
    decimals: meta.decimals,
  };
  cache.set(cacheKey, res, OHLC_FALLBACK_TTL_MS);
  return res;
}

type ResolvedMeta = NonNullable<ReturnType<typeof resolveAssetMeta>>;

/**
 * Batch histori lama (Binance `endTime`). Tidak pernah memakai data cadangan: bila gagal atau provider bukan
 * Binance, respons berisi `bars: []` sehingga chart tidak pernah ditempeli candle karangan.
 */
async function getOlderBatch(
  req: OhlcRequest,
  endTime: number,
  meta: ResolvedMeta,
  deps: { fetchImpl: FetchLike; now: () => number; cache: TTLCache<OhlcResponse>; cacheKey: string; timeoutMs?: number },
  base: Pick<OhlcResponse, "key" | "market" | "symbol" | "interval" | "range">,
): Promise<OhlcResponse> {
  const empty = (status: OhlcResponse["status"], hasMoreHistory: boolean): OhlcResponse => ({
    ...base,
    effectiveRange: req.range,
    status,
    source: meta.provider === "binance" ? "binance" : meta.provider,
    updatedAt: new Date(deps.now()).toISOString(),
    bars: [],
    decimals: meta.decimals,
    endTime,
    hasMoreHistory,
  });
  if (meta.provider !== "binance" || !meta.providerSymbol) return empty("unavailable", false);

  const t = timeoutController(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const raw = await fetchBinanceKlines(meta.providerSymbol, BINANCE_INTERVAL[req.interval], BINANCE_HISTORY_LIMIT, {
      fetchImpl: deps.fetchImpl,
      signal: t.signal,
      endTimeMs: endTime * 1000,
    });
    const bars = raw.filter((b) => b.time <= endTime);
    const res: OhlcResponse = {
      ...empty("live", raw.length >= BINANCE_HISTORY_LIMIT),
      bars,
      decimals: meta.dynamic && bars.length > 0 ? decimalsForPrice(bars[bars.length - 1].close) : meta.decimals,
    };
    // Histori lama tidak berubah lagi: aman di-cache lebih lama.
    deps.cache.set(deps.cacheKey, res, OHLC_HISTORY_TTL_MS);
    return res;
  } catch {
    // Gagal sementara: jangan di-cache lama, dan jangan tandai histori habis.
    const res = empty("unavailable", true);
    deps.cache.set(deps.cacheKey, res, OHLC_FALLBACK_TTL_MS);
    return res;
  } finally {
    t.done();
  }
}
