/**
 * Dividen & aksi korporasi dari Yahoo Finance `/v8/finance/chart/{symbol}?range=5y&interval=1d&events=div,split`
 * (endpoint chart publik, tanpa crumb). Ekstraksi murni (`extractCorporateActions`) terpisah dari fetch agar bisa diuji.
 */
import type { OhlcBar } from "@/data/types";
import { getJson, type FetchLike } from "./http";
import { YAHOO_BASE_URL, normalizeYahooOhlc, type YahooChartResponse } from "./providers/yahoo";

const DAY = 86_400;
const YEAR = 365 * DAY;

/** Respons chart Yahoo + blok `events` (dividen & split). */
export interface YahooChartEventsResponse extends YahooChartResponse {
  chart?: YahooChartResponse["chart"] & {
    result?: Array<
      NonNullable<NonNullable<YahooChartResponse["chart"]>["result"]>[number] & {
        meta?: { currency?: string; regularMarketPrice?: number };
        events?: {
          dividends?: Record<string, { amount?: number; date?: number }>;
          splits?: Record<string, { date?: number; numerator?: number; denominator?: number; splitRatio?: string }>;
        };
      }
    > | null;
  };
}

export interface DividendEvent {
  /** Ex-date (detik epoch, sesuai Yahoo). */
  exDate: number;
  amount: number;
  /** Yield saat itu: nominal ÷ close H-1 sebelum ex-date (%), `null` bila harga tidak ada. */
  yieldPct: number | null;
  /** Perubahan close H-1 → close ex-date (%), `null` bila bar tidak ada. */
  exDateDropPct: number | null;
}

export interface SplitEvent {
  date: number;
  numerator: number;
  denominator: number;
  /** Mis. `"2:1"` (2 saham baru untuk 1 saham lama). */
  ratio: string;
}

export interface CorporateActions {
  currency: string | null;
  /** Urut terbaru dulu. */
  dividends: DividendEvent[];
  splits: SplitEvent[];
  /** Total dividen 12 bulan terakhir; `null` bila tidak ada dividen sama sekali dalam data. */
  ttmDividend: number | null;
  /** TTM ÷ harga saat ini (%). */
  dividendYieldPct: number | null;
  /** Rata-rata jumlah pembagian per tahun dalam rentang data (0 bila tidak pernah). */
  frequencyPerYear: number;
  lastExDate: number | null;
  /** Rata-rata perubahan close H-1 → ex-date dari bar 5 tahun (%). */
  avgExDateDropPct: number | null;
}

export const EMPTY_CORPORATE_ACTIONS: CorporateActions = {
  currency: null,
  dividends: [],
  splits: [],
  ttmDividend: null,
  dividendYieldPct: null,
  frequencyPerYear: 0,
  lastExDate: null,
  avgExDateDropPct: null,
};

export function corporateActionsUrl(providerSymbol: string) {
  const p = new URLSearchParams({ range: "5y", interval: "1d", events: "div,split", includePrePost: "false" });
  return `${YAHOO_BASE_URL}/v8/finance/chart/${encodeURIComponent(providerSymbol)}?${p.toString()}`;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Indeks bar ex-date: bar pertama yang dimulai ≥ setengah hari sebelum tanggal event (toleransi zona waktu bursa). */
function exDateIndex(bars: readonly OhlcBar[], date: number): number {
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].time >= date - DAY / 2) return bars[i].time - date <= 5 * DAY ? i : -1;
  }
  return -1;
}

/**
 * Ekstrak dividen (5Y), TTM, yield, frekuensi, ex-date terakhir, rata-rata penurunan di ex-date, dan riwayat split.
 * Tanpa dividen/split → daftar kosong dan metrik `null` (tidak dikarang).
 */
export function extractCorporateActions(json: YahooChartEventsResponse | null | undefined, currentPrice?: number | null, nowSec?: number): CorporateActions {
  const res = json?.chart?.result?.[0];
  if (!res) return { ...EMPTY_CORPORATE_ACTIONS };
  const bars = normalizeYahooOhlc(json as YahooChartResponse);
  const price = isNum(currentPrice) && currentPrice > 0 ? currentPrice : isNum(res.meta?.regularMarketPrice) ? res.meta!.regularMarketPrice! : bars.at(-1)?.close ?? null;
  const now = nowSec ?? bars.at(-1)?.time ?? Math.floor(Date.now() / 1000);

  const raw = Object.values(res.events?.dividends ?? {})
    .filter((d) => isNum(d?.amount) && d.amount! > 0 && isNum(d?.date))
    .map((d) => ({ date: d.date!, amount: d.amount! }))
    .sort((a, b) => a.date - b.date);

  const dividends: DividendEvent[] = raw.map(({ date, amount }) => {
    const i = exDateIndex(bars, date);
    const prev = i > 0 ? bars[i - 1] : i === -1 ? [...bars].reverse().find((b) => b.time < date) : undefined;
    const yieldPct = prev && prev.close > 0 ? r2((amount / prev.close) * 100) : null;
    const exDateDropPct = i > 0 && bars[i - 1].close > 0 ? r2((bars[i].close / bars[i - 1].close - 1) * 100) : null;
    return { exDate: date, amount, yieldPct, exDateDropPct };
  });

  const splits: SplitEvent[] = Object.values(res.events?.splits ?? {})
    .filter((s) => isNum(s?.date) && isNum(s?.numerator) && isNum(s?.denominator) && s.numerator! > 0 && s.denominator! > 0)
    .map((s) => ({ date: s.date!, numerator: s.numerator!, denominator: s.denominator!, ratio: `${s.numerator}:${s.denominator}` }))
    .sort((a, b) => b.date - a.date);

  if (dividends.length === 0) {
    return { ...EMPTY_CORPORATE_ACTIONS, currency: res.meta?.currency ?? null, splits };
  }

  const ttm = dividends.filter((d) => d.exDate > now - YEAR && d.exDate <= now + DAY).reduce((a, d) => a + d.amount, 0);
  const years = Math.min(5, Math.max(1, (now - dividends[0].exDate) / YEAR));
  const drops = dividends.map((d) => d.exDateDropPct).filter(isNum);
  return {
    currency: res.meta?.currency ?? null,
    dividends: [...dividends].reverse(),
    splits,
    ttmDividend: Math.round(ttm * 10_000) / 10_000,
    dividendYieldPct: price && price > 0 ? r2((ttm / price) * 100) : null,
    frequencyPerYear: Math.max(1, Math.round(dividends.length / years)),
    lastExDate: dividends[dividends.length - 1].exDate,
    avgExDateDropPct: drops.length > 0 ? r2(drops.reduce((a, v) => a + v, 0) / drops.length) : null,
  };
}

/** Ambil chart 5Y + events. Melempar error bila HTTP gagal (ditangani pemanggil). */
export async function fetchCorporateActions(providerSymbol: string, fetchImpl: FetchLike, signal: AbortSignal): Promise<{ actions: CorporateActions; price: number | null }> {
  const json = await getJson<YahooChartEventsResponse>(fetchImpl, corporateActionsUrl(providerSymbol), signal);
  const meta = json.chart?.result?.[0]?.meta;
  const price = isNum(meta?.regularMarketPrice) ? meta!.regularMarketPrice! : null;
  return { actions: extractCorporateActions(json, price), price };
}
