/**
 * Universal Symbol Search: registry bawaan (selalu, paling atas) + Yahoo Finance autocomplete +
 * daftar pair spot USDT Binance. Provider eksternal yang gagal/timeout diabaikan (tidak pernah 500).
 */
import { ASSET_REGISTRY, assetKey } from "@/data/assetRegistry";
import type { AssetMeta, MarketCode } from "@/data/types";
import { BROWSER_UA, timeoutController, type FetchLike } from "./http";
import { BINANCE_BASE_URL } from "./providers/binance";
import { YAHOO_BASE_URL } from "./providers/yahoo";
import { decimalsFromTick, dynamicMeta } from "./symbols";
import { TTLCache } from "./ttlCache";

export type SearchCategory = "ALL" | "IDX" | "US" | "CRYPTO" | "MACRO";
export const SEARCH_CATEGORY_IDS: SearchCategory[] = ["ALL", "IDX", "US", "CRYPTO", "MACRO"];
export const CATEGORY_MARKETS: Record<SearchCategory, MarketCode[]> = {
  ALL: ["IDX", "US", "CRYPTO", "COMMODITIES", "FX", "BONDS", "INDEX"],
  IDX: ["IDX"],
  US: ["US"],
  CRYPTO: ["CRYPTO"],
  MACRO: ["INDEX", "FX", "BONDS", "COMMODITIES"],
};

export const SEARCH_TTL_MS = 5 * 60_000;
export const BINANCE_SYMBOLS_TTL_MS = 6 * 60 * 60_000;
export const SEARCH_TIMEOUT_MS = 5_000;
export const MAX_RESULTS = 25;
export const MAX_QUERY_LEN = 40;

export type SearchSource = "registry" | "yahoo" | "binance";

export interface SearchResult extends AssetMeta {
  key: string;
  source: SearchSource;
}

export interface SearchResponse {
  query: string;
  category: SearchCategory;
  results: SearchResult[];
  /** Status tiap provider eksternal: ok / error / skipped (kategori tidak relevan). */
  providers: { yahoo: "ok" | "error" | "skipped"; binance: "ok" | "error" | "skipped" };
  updatedAt: string;
}

/* ---------------- registry ---------------- */

function rankOf(symbol: string, name: string, q: string): number {
  const s = symbol.toUpperCase();
  if (s === q) return 0;
  if (s.startsWith(q)) return 1;
  if (s.includes(q)) return 2;
  if (name.toUpperCase().includes(q)) return 3;
  return -1;
}

export function searchRegistry(q: string, category: SearchCategory): SearchResult[] {
  const markets = CATEGORY_MARKETS[category];
  const Q = q.trim().toUpperCase();
  return ASSET_REGISTRY.filter((m) => markets.includes(m.market))
    .map((m) => ({ m, r: Math.min(...[rankOf(m.symbol, m.name, Q), rankOf((m.providerSymbol ?? "").replace(/\.JK$/, ""), "", Q)].map((x) => (x < 0 ? 99 : x))) }))
    .filter((x) => x.r < 99)
    .sort((a, b) => a.r - b.r || a.m.symbol.localeCompare(b.m.symbol))
    .map(({ m }) => ({ ...m, key: assetKey(m.market, m.symbol), source: "registry" as const }));
}

/* ---------------- Yahoo autocomplete ---------------- */

interface YahooSearchQuote {
  symbol?: string;
  shortname?: string;
  longname?: string;
  exchange?: string;
  exchDisp?: string;
  quoteType?: string;
}

const US_EXCHANGES = new Set(["NMS", "NGM", "NCM", "NAS", "NYQ", "NYS", "ASE", "PCX", "BTS", "NIM", "CBO"]);

export function yahooSearchUrl(q: string) {
  return `${YAHOO_BASE_URL}/v1/finance/search?${new URLSearchParams({ q, quotesCount: "15", newsCount: "0" }).toString()}`;
}

/** Petakan satu hasil Yahoo ke ticker terminal; `null` bila bursa/jenis tidak didukung. */
export function mapYahooQuote(y: YahooSearchQuote): SearchResult | null {
  const raw = (y.symbol ?? "").toUpperCase();
  if (!raw) return null;
  const name = y.longname || y.shortname || raw;
  const type = (y.quoteType ?? "").toUpperCase();
  const exch = (y.exchange ?? "").toUpperCase();
  let meta: AssetMeta | null = null;
  if (raw.endsWith(".JK")) meta = dynamicMeta("IDX", raw, { name, exchange: "IDX" });
  else if (raw.startsWith("^") || type === "INDEX") meta = dynamicMeta("INDEX", raw, { name, exchange: y.exchDisp ?? "Index" });
  else if (raw.endsWith("=X") || type === "CURRENCY") meta = dynamicMeta("FX", raw, { name });
  else if (raw.endsWith("=F") || type === "FUTURE") meta = dynamicMeta("COMMODITIES", raw, { name, exchange: y.exchDisp ?? "Futures" });
  else if ((type === "EQUITY" || type === "ETF") && US_EXCHANGES.has(exch) && !raw.includes(".")) meta = dynamicMeta("US", raw, { name, exchange: y.exchDisp ?? exch });
  if (!meta) return null;
  return { ...meta, key: assetKey(meta.market, meta.symbol), source: "yahoo" };
}

export async function searchYahoo(q: string, fetchImpl: FetchLike, signal: AbortSignal): Promise<SearchResult[]> {
  const res = await fetchImpl(yahooSearchUrl(q), { signal, cache: "no-store", headers: { accept: "application/json", "user-agent": BROWSER_UA } });
  if (!res.ok) throw new Error(`Yahoo search HTTP ${res.status}`);
  const body = (await res.json()) as { quotes?: YahooSearchQuote[] };
  return (body.quotes ?? []).map(mapYahooQuote).filter((r): r is SearchResult => r !== null);
}

/* ---------------- Binance exchangeInfo ---------------- */

export interface BinanceSymbolLite {
  symbol: string;
  baseAsset: string;
  decimals: number;
}

interface BinanceExchangeInfo {
  symbols?: { symbol: string; status: string; baseAsset: string; quoteAsset: string; filters?: { filterType: string; tickSize?: string }[] }[];
}

export const binanceExchangeInfoUrl = () => `${BINANCE_BASE_URL}/api/v3/exchangeInfo?permissions=SPOT`;

/** Hanya pair `TRADING` dengan quote USDT; desimal dari PRICE_FILTER.tickSize. */
export function parseExchangeInfo(body: BinanceExchangeInfo): BinanceSymbolLite[] {
  return (body.symbols ?? [])
    .filter((s) => s.status === "TRADING" && s.quoteAsset === "USDT" && /^[A-Z0-9]{2,15}USDT$/.test(s.symbol))
    .map((s) => ({
      symbol: s.symbol,
      baseAsset: s.baseAsset,
      decimals: decimalsFromTick(s.filters?.find((f) => f.filterType === "PRICE_FILTER")?.tickSize ?? "0.0001"),
    }));
}

export function filterBinanceSymbols(list: readonly BinanceSymbolLite[], q: string, limit = 15): SearchResult[] {
  const Q = q.trim().toUpperCase().replace(/[-/]/g, "");
  const base = Q.endsWith("USDT") ? Q.slice(0, -4) : Q;
  if (!base) return [];
  return list
    .map((s) => ({ s, r: s.baseAsset === base ? 0 : s.symbol === Q ? 0 : s.baseAsset.startsWith(base) ? 1 : s.symbol.includes(base) ? 2 : -1 }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.s.baseAsset.length - b.s.baseAsset.length || a.s.symbol.localeCompare(b.s.symbol))
    .slice(0, limit)
    .map(({ s }) => {
      const meta = dynamicMeta("CRYPTO", s.symbol, { name: `${s.baseAsset} / Tether`, decimals: s.decimals })!;
      return { ...meta, key: assetKey("CRYPTO", s.symbol), source: "binance" as const };
    });
}

/* ---------------- gabungan ---------------- */

export interface SearchDeps {
  fetchImpl?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
  cache?: TTLCache<SearchResponse>;
  binanceCache?: TTLCache<BinanceSymbolLite[]>;
}

const g = globalThis as unknown as { __tpSearchCache?: TTLCache<SearchResponse>; __tpBinanceSymbols?: TTLCache<BinanceSymbolLite[]> };
const sharedCache = (g.__tpSearchCache ??= new TTLCache<SearchResponse>());
const sharedBinance = (g.__tpBinanceSymbols ??= new TTLCache<BinanceSymbolLite[]>());

/** Gabung & dedupe berdasarkan `MARKET:SYMBOL`; urutan sumber pertama yang menang (registry dulu). */
export function mergeResults(groups: SearchResult[][], category: SearchCategory, limit = MAX_RESULTS): SearchResult[] {
  const markets = CATEGORY_MARKETS[category];
  const seen = new Map<string, SearchResult>();
  for (const list of groups) for (const r of list) if (markets.includes(r.market) && !seen.has(r.key)) seen.set(r.key, r);
  return [...seen.values()].slice(0, limit);
}

/** Bersihkan query: maks. 40 karakter dari huruf, angka, spasi, dan . - ^ = & / */
export function sanitizeQuery(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[^\p{L}\p{N}\s.\-^=&/]/gu, "").trim().slice(0, MAX_QUERY_LEN);
}

export async function searchSymbols(rawQ: string, category: SearchCategory, deps: SearchDeps = {}): Promise<SearchResponse> {
  const now = deps.now ?? Date.now;
  const q = sanitizeQuery(rawQ);
  const cache = deps.cache ?? sharedCache;
  const cacheKey = `${category}|${q.toUpperCase()}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const local = searchRegistry(q, category);
  const markets = CATEGORY_MARKETS[category];
  const wantYahoo = q.length >= 1 && markets.some((m) => m !== "CRYPTO");
  const wantBinance = q.length >= 1 && markets.includes("CRYPTO");
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const t = timeoutController(deps.timeoutMs ?? SEARCH_TIMEOUT_MS);
  const providers: SearchResponse["providers"] = { yahoo: wantYahoo ? "ok" : "skipped", binance: wantBinance ? "ok" : "skipped" };

  const yahooTask = async (): Promise<SearchResult[]> => {
    if (!wantYahoo) return [];
    try {
      const queries = category === "IDX" && !/\.JK$/i.test(q) ? [q, `${q}.JK`] : [q];
      const lists = await Promise.all(queries.map((x) => searchYahoo(x, fetchImpl, t.signal)));
      return lists.flat();
    } catch {
      providers.yahoo = "error";
      return [];
    }
  };
  const binanceTask = async (): Promise<SearchResult[]> => {
    if (!wantBinance) return [];
    try {
      const bc = deps.binanceCache ?? sharedBinance;
      const list = await bc.getOrLoad("spot-usdt", BINANCE_SYMBOLS_TTL_MS, async () => {
        const res = await fetchImpl(binanceExchangeInfoUrl(), { signal: t.signal, cache: "no-store", headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`Binance exchangeInfo HTTP ${res.status}`);
        const parsed = parseExchangeInfo((await res.json()) as BinanceExchangeInfo);
        if (parsed.length === 0) throw new Error("Binance exchangeInfo kosong");
        return parsed;
      });
      return filterBinanceSymbols(list, q);
    } catch {
      providers.binance = "error";
      return [];
    }
  };

  try {
    const [yahoo, binance] = await Promise.all([yahooTask(), binanceTask()]);
    const res: SearchResponse = { query: q, category, results: mergeResults([local, binance, yahoo], category), providers, updatedAt: new Date(now()).toISOString() };
    // Hasil dengan provider gagal di-cache singkat saja supaya cepat pulih.
    cache.set(cacheKey, res, providers.yahoo === "error" || providers.binance === "error" ? 30_000 : SEARCH_TTL_MS);
    return res;
  } finally {
    t.done();
  }
}
