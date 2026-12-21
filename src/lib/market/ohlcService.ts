import { FALLBACK_QUOTES, assetKey, getAssetMeta } from "@/data/assetRegistry";
import type { ChartInterval, OhlcBar, OhlcRange, OhlcResponse } from "@/data/types";
import { generateFallbackOhlc } from "./fallbackOhlc";
import { DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "./http";
import {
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
import { TTLCache } from "./ttlCache";

export const OHLC_TTL_MS = 45_000;
export const OHLC_FALLBACK_TTL_MS = 15_000;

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
}

/** `null` bila simbol tidak terdaftar. Selain itu tidak pernah melempar error. */
export async function getOhlc(req: OhlcRequest, depsIn: OhlcServiceDeps = {}): Promise<OhlcResponse | null> {
  const meta = getAssetMeta(req.market, req.symbol);
  if (!meta) return null;
  const fetchImpl = depsIn.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = depsIn.now ?? Date.now;
  const cache = depsIn.cache ?? sharedCache;
  const key = assetKey(meta.market, meta.symbol);
  const cacheKey = `${key}|${req.interval}|${req.range}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const base = { key, market: meta.market, symbol: meta.symbol, interval: req.interval, range: req.range };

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
        const res: OhlcResponse = {
          ...base,
          effectiveRange,
          status: "live",
          source: meta.provider,
          updatedAt: new Date(now()).toISOString(),
          bars,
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
  };
  cache.set(cacheKey, res, OHLC_FALLBACK_TTL_MS);
  return res;
}
