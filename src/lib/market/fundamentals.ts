/**
 * Snapshot fundamental (PER, PBV, ROE, DER, margin, EPS, market cap) dari Yahoo `quoteSummary` + aksi korporasi.
 *
 * `quoteSummary` butuh cookie + crumb; helper di sini ringan (timeout 6 detik) dan bila diblokir, respons tetap berisi
 * `corporateActions` dengan `fundamentals: null` — angka tidak pernah dikarang.
 */
import { assetKey } from "@/data/assetRegistry";
import type { MarketCode } from "@/data/types";
import { EMPTY_CORPORATE_ACTIONS, fetchCorporateActions, type CorporateActions } from "./corporateActions";
import { BROWSER_UA, DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "./http";
import { resolveAssetMeta } from "./symbols";
import { TTLCache } from "./ttlCache";

export const FUNDAMENTALS_TTL_MS = 6 * 60 * 60_000;
export const QUOTE_SUMMARY_BASE_URL = "https://query2.finance.yahoo.com";
export const QUOTE_SUMMARY_MODULES = "summaryDetail,defaultKeyStatistics,financialData,price";

export interface Fundamentals {
  per: number | null;
  forwardPer: number | null;
  pbv: number | null;
  roePct: number | null;
  /** Debt-to-equity dalam persen (Yahoo `debtToEquity`, mis. 45 = 0,45×). */
  derPct: number | null;
  netMarginPct: number | null;
  eps: number | null;
  marketCap: number | null;
  currency: string | null;
}

export type FundamentalLabel = "MENARIK" | "WAJAR" | "MAHAL" | "BELUM TERSEDIA";

export interface FundamentalFlag {
  tone: "up" | "down" | "warn" | "neutral";
  text: string;
}

export interface FundamentalHealth {
  label: FundamentalLabel;
  flags: FundamentalFlag[];
  summary: string;
}

export interface FundamentalsResponse {
  key: string;
  market: MarketCode;
  symbol: string;
  price: number | null;
  corporateActions: CorporateActions;
  fundamentals: Fundamentals | null;
  health: FundamentalHealth;
  sources: { chart: "ok" | "error"; quoteSummary: "ok" | "blocked" | "empty" };
  updatedAt: string;
}

/* ---------------- parser quoteSummary (murni) ---------------- */

type YVal = { raw?: number } | number | null | undefined;
interface QuoteSummaryJson {
  quoteSummary?: {
    result?: Array<{
      summaryDetail?: Record<string, YVal | string>;
      defaultKeyStatistics?: Record<string, YVal>;
      financialData?: Record<string, YVal | string>;
      price?: Record<string, YVal | string>;
    }> | null;
    error?: unknown;
  };
}

const val = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : v && typeof v === "object" && "raw" in v ? (v as { raw?: unknown }).raw : null;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const pct = (v: number | null) => (v === null ? null : Math.round(v * 10_000) / 100);
const r2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);

/** Petakan respons `quoteSummary` ke `Fundamentals`; `null` bila tidak ada satu angka pun. */
export function parseQuoteSummary(json: unknown): Fundamentals | null {
  const res = (json as QuoteSummaryJson)?.quoteSummary?.result?.[0];
  if (!res) return null;
  const sd = res.summaryDetail ?? {};
  const ks = res.defaultKeyStatistics ?? {};
  const fd = res.financialData ?? {};
  const pr = res.price ?? {};
  const f: Fundamentals = {
    per: r2(val(sd.trailingPE)),
    forwardPer: r2(val(sd.forwardPE) ?? val(ks.forwardPE)),
    pbv: r2(val(ks.priceToBook)),
    roePct: pct(val(fd.returnOnEquity)),
    derPct: r2(val(fd.debtToEquity)),
    netMarginPct: pct(val(fd.profitMargins) ?? val(ks.profitMargins)),
    eps: r2(val(ks.trailingEps)),
    marketCap: val(pr.marketCap) ?? val(sd.marketCap),
    currency: typeof pr.currency === "string" ? pr.currency : typeof sd.currency === "string" ? (sd.currency as string) : null,
  };
  const hasAny = (["per", "forwardPer", "pbv", "roePct", "derPct", "netMarginPct", "eps", "marketCap"] as const).some((k) => f[k] !== null);
  return hasAny ? f : null;
}

/* ---------------- evaluasi kesehatan (murni) ---------------- */

/**
 * Label valuasi sederhana lintas sektor (edukatif, bukan rekomendasi):
 * - PER ≤ 12 murah, 12–25 wajar, > 25 mahal; PBV ≤ 1,5 murah, ≤ 3 wajar, > 3 mahal.
 * - MENARIK: ada sinyal murah, tidak ada sinyal mahal, laba positif, dan ROE ≥ 10% bila diketahui.
 * - MAHAL: ada sinyal mahal tanpa sinyal murah, atau laba negatif.
 * - BELUM TERSEDIA: PER dan PBV sama-sama tidak ada.
 * Bendera kualitas: ROE, DER, margin bersih.
 */
export function evaluateFundamentalHealth(f: Fundamentals | null | undefined): FundamentalHealth {
  const flags: FundamentalFlag[] = [];
  if (!f || (f.per === null && f.pbv === null)) {
    return { label: "BELUM TERSEDIA", flags, summary: "Data valuasi (PER/PBV) belum tersedia dari sumber." };
  }
  const loss = (f.eps !== null && f.eps < 0) || (f.per !== null && f.per <= 0) || (f.netMarginPct !== null && f.netMarginPct < 0);
  let cheap = 0;
  let expensive = 0;
  if (f.per !== null && f.per > 0) {
    if (f.per <= 12) {
      cheap++;
      flags.push({ tone: "up", text: `PER ${f.per.toFixed(1)}× rendah` });
    } else if (f.per > 25) {
      expensive++;
      flags.push({ tone: "warn", text: `PER ${f.per.toFixed(1)}× tinggi` });
    }
  }
  if (f.pbv !== null && f.pbv > 0) {
    if (f.pbv <= 1.5) {
      cheap++;
      flags.push({ tone: "up", text: `PBV ${f.pbv.toFixed(2)}× rendah` });
    } else if (f.pbv > 3) {
      expensive++;
      flags.push({ tone: "warn", text: `PBV ${f.pbv.toFixed(2)}× tinggi` });
    }
  }
  if (loss) flags.push({ tone: "down", text: "Laba negatif: PER tidak bermakna" });
  if (f.roePct !== null) {
    if (f.roePct >= 15) flags.push({ tone: "up", text: `ROE ${f.roePct.toFixed(1)}% tinggi` });
    else if (f.roePct < 8) flags.push({ tone: "warn", text: `ROE ${f.roePct.toFixed(1)}% rendah` });
  }
  if (f.derPct !== null && f.derPct > 150) flags.push({ tone: "warn", text: `DER ${(f.derPct / 100).toFixed(2)}× tinggi` });
  if (f.netMarginPct !== null && f.netMarginPct >= 20) flags.push({ tone: "up", text: `Margin bersih ${f.netMarginPct.toFixed(1)}%` });

  let label: FundamentalLabel;
  if (loss || (expensive > 0 && cheap === 0)) label = "MAHAL";
  else if (cheap > 0 && expensive === 0 && (f.roePct === null || f.roePct >= 10)) label = "MENARIK";
  else label = "WAJAR";
  const summary =
    label === "MENARIK"
      ? "Valuasi relatif rendah dengan profitabilitas memadai."
      : label === "MAHAL"
        ? loss
          ? "Perusahaan mencatat rugi; valuasi berbasis laba tidak bermakna."
          : "Valuasi relatif tinggi dibanding patokan umum."
        : "Valuasi berada di kisaran umum.";
  return { label, flags, summary };
}

/* ---------------- cookie + crumb (ringan) ---------------- */

let crumbCache: { cookie: string; crumb: string; at: number } | null = null;
const CRUMB_TTL_MS = 60 * 60_000;

/** Hanya untuk test. */
export function __resetCrumb() {
  crumbCache = null;
}

function cookieFrom(res: Response): string {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const list = typeof h.getSetCookie === "function" ? h.getSetCookie() : (res.headers.get("set-cookie") ?? "").split(/,(?=\s*[A-Za-z0-9_-]+=)/);
  return list
    .map((c) => c.split(";")[0].trim())
    .filter((c) => c.includes("="))
    .join("; ");
}

async function getCrumb(fetchImpl: FetchLike, signal: AbortSignal, now: number): Promise<{ cookie: string; crumb: string } | null> {
  if (crumbCache && now - crumbCache.at < CRUMB_TTL_MS) return crumbCache;
  const home = await fetchImpl("https://fc.yahoo.com/", { signal, redirect: "manual", headers: { "user-agent": BROWSER_UA } });
  const cookie = cookieFrom(home);
  if (!cookie) return null;
  const res = await fetchImpl(`${QUOTE_SUMMARY_BASE_URL}/v1/test/getcrumb`, { signal, headers: { "user-agent": BROWSER_UA, cookie } });
  if (!res.ok) return null;
  const crumb = (await res.text()).trim();
  if (!crumb || crumb.length > 64 || /[<\s]/.test(crumb)) return null;
  crumbCache = { cookie, crumb, at: now };
  return crumbCache;
}

/** quoteSummary dengan crumb; `null` bila diblokir/ditolak (tidak melempar). */
export async function fetchQuoteSummary(providerSymbol: string, fetchImpl: FetchLike, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now()): Promise<{ status: "ok" | "blocked" | "empty"; fundamentals: Fundamentals | null }> {
  const t = timeoutController(timeoutMs);
  try {
    const auth = await getCrumb(fetchImpl, t.signal, now);
    if (!auth) return { status: "blocked", fundamentals: null };
    const p = new URLSearchParams({ modules: QUOTE_SUMMARY_MODULES, crumb: auth.crumb });
    const res = await fetchImpl(`${QUOTE_SUMMARY_BASE_URL}/v10/finance/quoteSummary/${encodeURIComponent(providerSymbol)}?${p.toString()}`, {
      signal: t.signal,
      headers: { accept: "application/json", "user-agent": BROWSER_UA, cookie: auth.cookie },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) crumbCache = null;
      return { status: "blocked", fundamentals: null };
    }
    const f = parseQuoteSummary(await res.json());
    return { status: f ? "ok" : "empty", fundamentals: f };
  } catch {
    return { status: "blocked", fundamentals: null };
  } finally {
    t.done();
  }
}

/* ---------------- service ---------------- */

export interface FundamentalsDeps {
  fetchImpl?: FetchLike;
  cache?: TTLCache<FundamentalsResponse>;
  now?: () => number;
  timeoutMs?: number;
}

const sharedCache = new TTLCache<FundamentalsResponse>();

/** Hanya saham IDX & US yang punya data fundamental. */
export const FUNDAMENTAL_MARKETS: readonly MarketCode[] = ["IDX", "US"];

/** Snapshot fundamental + aksi korporasi (cache 6 jam). `null` bila simbol tidak dikenal / bukan saham IDX/US. */
export async function getFundamentals(market: string, symbol: string, deps: FundamentalsDeps = {}): Promise<FundamentalsResponse | null> {
  const meta = resolveAssetMeta(market, symbol);
  if (!meta || !meta.providerSymbol || !FUNDAMENTAL_MARKETS.includes(meta.market)) return null;
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = deps.now ?? Date.now;
  const cache = deps.cache ?? sharedCache;
  const key = assetKey(meta.market, meta.symbol);
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const providerSymbol = meta.providerSymbol;
  // Bila kedua sumber gagal, respons tetap dikembalikan tetapi tidak di-cache (agar dicoba lagi berikutnya).
  class Uncached extends Error {
    constructor(readonly body: FundamentalsResponse) {
      super("uncached");
    }
  }
  return cache.getOrLoad(key, FUNDAMENTALS_TTL_MS, async () => {
    const t = timeoutController(timeoutMs);
    const [chart, summary] = await Promise.all([
      fetchCorporateActions(providerSymbol, fetchImpl, t.signal).then(
        (r) => ({ ok: true as const, ...r }),
        () => ({ ok: false as const, actions: EMPTY_CORPORATE_ACTIONS, price: null }),
      ),
      fetchQuoteSummary(providerSymbol, fetchImpl, timeoutMs, now()),
    ]).finally(() => t.done());
    const actions = chart.ok ? chart.actions : EMPTY_CORPORATE_ACTIONS;
    const body: FundamentalsResponse = {
      key,
      market: meta.market,
      symbol: meta.symbol,
      price: chart.price,
      corporateActions: actions,
      fundamentals: summary.fundamentals,
      health: evaluateFundamentalHealth(summary.fundamentals),
      sources: { chart: chart.ok ? "ok" : "error", quoteSummary: summary.status },
      updatedAt: new Date(now()).toISOString(),
    };
    if (!chart.ok && !summary.fundamentals) throw new Uncached(body);
    return body;
  }).catch((err: unknown) => {
    if (err instanceof Uncached) return err.body;
    throw err;
  });
}
