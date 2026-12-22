import { FALLBACK_QUOTES, assetKey, getMetasForScope } from "@/data/assetRegistry";
import type { AssetMeta, LiveQuote, MarketScopeId, QuotesResponse } from "@/data/types";
import { DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "./http";
import { fetchBinanceQuotes } from "./providers/binance";
import { YAHOO_BATCH_TIMEOUT_MS, fetchYahooQuotes } from "./providers/yahoo";
import { resolveAssetMeta } from "./symbols";
import { TTLCache } from "./ttlCache";

/** Batas ticker tambahan (favorit/aktif di luar registry) per request quotes. */
export const MAX_EXTRA_KEYS = 30;

/** Parse `extra=IDX:BREN,US:PLTR` → metadata valid (registry atau dinamis), tanpa duplikat. */
export function parseExtraKeys(raw: string | null | undefined): AssetMeta[] {
  if (!raw) return [];
  const out = new Map<string, AssetMeta>();
  for (const part of raw.split(",").slice(0, MAX_EXTRA_KEYS)) {
    const i = part.indexOf(":");
    if (i <= 0) continue;
    const meta = resolveAssetMeta(part.slice(0, i), part.slice(i + 1));
    if (meta) out.set(assetKey(meta.market, meta.symbol), meta);
  }
  return [...out.values()];
}

export const QUOTE_TTL_MS = 25_000;
/** Jeda sebelum mencoba lagi provider yang baru saja gagal total. */
export const PROVIDER_COOLDOWN_MS = 15_000;

export interface QuoteServiceDeps {
  fetchImpl?: FetchLike;
  now?: () => number;
  /** Timeout batch Binance (default 6 detik). */
  timeoutMs?: number;
  /** Timeout batch Yahoo (default 12 detik; ikut `timeoutMs` jika hanya itu yang diisi). */
  yahooTimeoutMs?: number;
  cache?: TTLCache<LiveQuote>;
  cooldown?: TTLCache<true>;
}

// Singleton per proses server (bertahan saat HMR di dev).
const g = globalThis as unknown as { __tpQuoteCache?: TTLCache<LiveQuote>; __tpCooldown?: TTLCache<true> };
const sharedCache = (g.__tpQuoteCache ??= new TTLCache<LiveQuote>());
const sharedCooldown = (g.__tpCooldown ??= new TTLCache<true>());
/** Request provider yang sedang berjalan, per instance cache (dedupe permintaan bersamaan). */
const inflightByCache = new WeakMap<TTLCache<LiveQuote>, Map<string, Promise<Record<string, LiveQuote>>>>();

async function loadFromProviders(missing: AssetMeta[], deps: Required<QuoteServiceDeps>) {
  const binance = missing.filter((m) => m.provider === "binance");
  const yahoo = missing.filter((m) => m.provider === "yahoo");
  const live: Record<string, LiveQuote> = {};

  const runBinance = async () => {
    if (binance.length === 0 || deps.cooldown.has("binance")) return;
    const t = timeoutController(deps.timeoutMs);
    try {
      Object.assign(live, await fetchBinanceQuotes(binance, { fetchImpl: deps.fetchImpl, signal: t.signal }));
    } catch {
      deps.cooldown.set("binance", true, PROVIDER_COOLDOWN_MS);
    } finally {
      t.done();
    }
  };

  const runYahoo = async () => {
    if (yahoo.length === 0 || deps.cooldown.has("yahoo")) return;
    const t = timeoutController(deps.yahooTimeoutMs);
    try {
      const { quotes } = await fetchYahooQuotes(yahoo, { fetchImpl: deps.fetchImpl, signal: t.signal });
      if (Object.keys(quotes).length === 0) deps.cooldown.set("yahoo", true, PROVIDER_COOLDOWN_MS);
      Object.assign(live, quotes);
    } catch {
      deps.cooldown.set("yahoo", true, PROVIDER_COOLDOWN_MS);
    } finally {
      t.done();
    }
  };

  await Promise.all([runBinance(), runYahoo()]);
  for (const q of Object.values(live)) deps.cache.set(q.key, q, QUOTE_TTL_MS);
  return live;
}

/**
 * Quote untuk satu scope. Tidak pernah melempar error:
 * simbol yang gagal / tanpa mapping memakai FALLBACK_QUOTES.
 */
export async function getQuotes(scope: MarketScopeId, depsIn: QuoteServiceDeps = {}, extra: AssetMeta[] = []): Promise<QuotesResponse> {
  const deps: Required<QuoteServiceDeps> = {
    fetchImpl: depsIn.fetchImpl ?? ((input, init) => fetch(input, init)),
    now: depsIn.now ?? Date.now,
    timeoutMs: depsIn.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    yahooTimeoutMs: depsIn.yahooTimeoutMs ?? depsIn.timeoutMs ?? YAHOO_BATCH_TIMEOUT_MS,
    cache: depsIn.cache ?? sharedCache,
    cooldown: depsIn.cooldown ?? sharedCooldown,
  };

  const metas = getMetasForScope(scope);
  const inScope = new Set(metas.map((m) => assetKey(m.market, m.symbol)));
  // Ticker tambahan: registry di luar scope, atau ticker dinamis (tanpa harga cadangan).
  const extras = extra.filter((m) => m.providerSymbol && !inScope.has(assetKey(m.market, m.symbol)));
  const quotes: Record<string, LiveQuote> = {};
  const missing: AssetMeta[] = [];

  for (const m of [...metas, ...extras]) {
    if (!m.providerSymbol) continue;
    const key = assetKey(m.market, m.symbol);
    const hit = deps.cache.get(key);
    if (hit) quotes[key] = hit;
    else missing.push(m);
  }

  if (missing.length > 0) {
    const batchKey = missing.map((m) => assetKey(m.market, m.symbol)).join(",");
    let inflight = inflightByCache.get(deps.cache);
    if (!inflight) inflightByCache.set(deps.cache, (inflight = new Map()));
    let p = inflight.get(batchKey);
    if (!p) {
      const map = inflight;
      p = loadFromProviders(missing, deps).finally(() => map.delete(batchKey));
      map.set(batchKey, p);
    }
    Object.assign(quotes, await p);
  }

  const fallbackKeys: string[] = [];
  for (const m of [...metas, ...extras]) {
    const key = assetKey(m.market, m.symbol);
    // Ticker dinamis yang gagal tidak diberi harga karangan.
    if (!quotes[key] && FALLBACK_QUOTES[key]) {
      quotes[key] = FALLBACK_QUOTES[key];
      fallbackKeys.push(key);
    }
  }

  const supported = metas.filter((m) => m.providerSymbol);
  const isLive = (m: AssetMeta) => quotes[assetKey(m.market, m.symbol)].source !== "mock";
  const liveCount = supported.filter(isLive).length;
  const status =
    liveCount === 0 ? "mock" : liveCount === supported.length ? "live" : "partial";

  return {
    status,
    updatedAt: new Date(deps.now()).toISOString(),
    scope,
    sources: {
      binance: supported.some((m) => m.provider === "binance" && isLive(m)),
      yahoo: supported.some((m) => m.provider === "yahoo" && isLive(m)),
    },
    fallbackKeys,
    quotes,
  };
}

/** Quote terakhir yang ada di cache (dipakai generator OHLC cadangan). */
export function getCachedQuote(key: string) {
  return sharedCache.get(key);
}
