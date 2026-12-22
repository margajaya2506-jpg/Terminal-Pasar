/**
 * Radar berita: ambil beberapa RSS paralel (`Promise.allSettled`, timeout per sumber), parse, beri skor sentimen dan
 * tag ticker, lalu gabungkan tanpa duplikat. Cache 10 menit per scope+simbol.
 */
import { IDX_UNIVERSE } from "@/data/idxUniverse";
import { BROWSER_UA, DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "@/lib/market/http";
import { resolveAssetMeta } from "@/lib/market/symbols";
import { TTLCache } from "@/lib/market/ttlCache";
import { parseFeed } from "./rss";
import { matchTickers, scoreSentiment, type NewsSentiment, type TickerCandidate } from "./sentiment";

export const NEWS_TTL_MS = 10 * 60_000;
export const NEWS_LIMIT = 60;

export type NewsScope = "ALL" | "IDX" | "US";

export interface NewsSource {
  id: string;
  name: string;
  url: string;
  scopes: readonly NewsScope[];
}

/** Sumber RSS publik. URL dapat berubah sewaktu-waktu; sumber yang gagal dilewati tanpa menggagalkan yang lain. */
export const NEWS_SOURCES: readonly NewsSource[] = [
  { id: "cnbc-market", name: "CNBC Indonesia · Market", url: "https://www.cnbcindonesia.com/market/rss", scopes: ["ALL", "IDX"] },
  { id: "kontan-investasi", name: "Kontan · Investasi", url: "https://www.kontan.co.id/rss/investasi", scopes: ["ALL", "IDX"] },
  { id: "yahoo-finance", name: "Yahoo Finance", url: "https://finance.yahoo.com/news/rssindex", scopes: ["ALL", "US"] },
];

/** Feed Yahoo per simbol (mis. `BBCA.JK`, `AAPL`). */
export const yahooSymbolFeedUrl = (providerSymbol: string) =>
  `https://feeds.finance.yahoo.com/rss/2.0/headline?${new URLSearchParams({ s: providerSymbol, region: "US", lang: "en-US" }).toString()}`;

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  publishedAt: string | null;
  summary: string;
  source: string;
  sentiment: NewsSentiment;
  score: number;
  /** Kata kunci yang membentuk skor (untuk transparansi). */
  terms: string[];
  /** Kunci aset yang disebut, mis. `IDX:BBCA`. */
  tickers: string[];
}

export interface NewsResponse {
  scope: NewsScope;
  symbol: string | null;
  items: NewsItem[];
  counts: Record<NewsSentiment, number>;
  sources: { id: string; name: string; ok: boolean; count: number; error?: string }[];
  /** Nama sumber yang gagal dimuat (untuk tooltip badge sumber). */
  sourcesFailed: string[];
  updatedAt: string;
}

export const isNewsScope = (v: string | null | undefined): v is NewsScope => v === "ALL" || v === "IDX" || v === "US";

/** Satu sumber: ambil teks lalu parse; melempar bila HTTP gagal/timeout. */
async function fetchSource(src: { id: string; name: string; url: string }, fetchImpl: FetchLike, timeoutMs: number) {
  const t = timeoutController(timeoutMs);
  try {
    const res = await fetchImpl(src.url, {
      signal: t.signal,
      cache: "no-store",
      headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5", "user-agent": BROWSER_UA },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return parseFeed(text.slice(0, 2_000_000), src.name);
  } finally {
    t.done();
  }
}

/** Gabungkan, skor, tag ticker, dedupe (link atau judul sama), urut terbaru. Murni, dipakai service & test. */
export function buildNewsItems(feeds: { title: string; link: string; publishedAt: string | null; summary: string; source: string }[], candidates: readonly TickerCandidate[] = [], limit = NEWS_LIMIT): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const f of feeds) {
    const titleKey = f.title.toLowerCase().replace(/\W+/g, " ").trim();
    if (seen.has(f.link) || seen.has(titleKey)) continue;
    seen.add(f.link);
    seen.add(titleKey);
    const text = `${f.title}. ${f.summary}`;
    const s = scoreSentiment(text);
    out.push({
      id: `${f.source}|${f.link}`,
      title: f.title,
      link: f.link,
      publishedAt: f.publishedAt,
      summary: f.summary,
      source: f.source,
      sentiment: s.label,
      score: s.score,
      terms: [...s.positives, ...s.negatives].slice(0, 6),
      tickers: matchTickers(text, IDX_UNIVERSE, candidates),
    });
  }
  out.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return out.slice(0, limit);
}

export interface NewsDeps {
  fetchImpl?: FetchLike;
  cache?: TTLCache<NewsResponse>;
  now?: () => number;
  timeoutMs?: number;
}

const sharedCache = new TTLCache<NewsResponse>();

export async function getNews(scope: NewsScope, symbol: string | null, deps: NewsDeps = {}, market?: string | null): Promise<NewsResponse> {
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = deps.now ?? Date.now;
  const cache = deps.cache ?? sharedCache;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const meta = symbol ? resolveAssetMeta(market ?? (scope === "US" ? "US" : "IDX"), symbol) : null;
  const key = `${scope}|${meta ? `${meta.market}:${meta.symbol}` : ""}`;
  return cache.getOrLoad(key, NEWS_TTL_MS, async () => {
    const sources: { id: string; name: string; url: string }[] = NEWS_SOURCES.filter((s) => s.scopes.includes(scope));
    if (meta?.providerSymbol && (meta.market === "IDX" || meta.market === "US")) {
      sources.push({ id: `yahoo-${meta.symbol}`, name: `Yahoo Finance · ${meta.symbol}`, url: yahooSymbolFeedUrl(meta.providerSymbol) });
    }
    const settled = await Promise.allSettled(sources.map((s) => fetchSource(s, fetchImpl, timeoutMs)));
    const candidates: TickerCandidate[] = meta ? [{ key: `${meta.market}:${meta.symbol}`, symbol: meta.symbol, name: meta.name }] : [];
    const items = buildNewsItems(
      settled.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
      candidates,
    );
    const counts: Record<NewsSentiment, number> = { POSITIF: 0, NETRAL: 0, NEGATIF: 0 };
    for (const it of items) counts[it.sentiment]++;
    const sourceStatus = sources.map((s, i) => {
      const r = settled[i];
      return r.status === "fulfilled"
        ? { id: s.id, name: s.name, ok: true, count: r.value.length }
        : { id: s.id, name: s.name, ok: false, count: 0, error: r.reason instanceof Error ? r.reason.message.slice(0, 80) : "gagal" };
    });
    return {
      scope,
      symbol: meta?.symbol ?? null,
      items,
      counts,
      sources: sourceStatus,
      sourcesFailed: sourceStatus.filter((s) => !s.ok).map((s) => s.name),
      updatedAt: new Date(now()).toISOString(),
    };
  });
}
