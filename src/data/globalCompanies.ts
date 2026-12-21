/**
 * Emiten terbesar dunia berdasarkan market cap (USD) — DATA CONTOH.
 * Untuk emiten yang ada di registry (`assetKey`), harga & market cap ikut quote live
 * (market cap diskalakan dengan rasio harga live / harga acuan).
 */
export interface GlobalCompany {
  rank: number;
  name: string;
  ticker: string;
  exchange: string;
  country: string;
  sector: string;
  /** Market cap acuan, USD. */
  marketCapUsd: number;
  /** Harga acuan (mata uang bursa). */
  last: number;
  changePct: number;
  currency: string;
  /** Kunci registry jika emiten ini bisa dibuka di terminal. */
  assetKey?: string;
}

export const GLOBAL_COMPANIES_AS_OF = "2026-12-19";

export const GLOBAL_COMPANIES: GlobalCompany[] = [
  { rank: 1, name: "NVIDIA", ticker: "NVDA", exchange: "NASDAQ", country: "US", sector: "Semiconductors", marketCapUsd: 4.55e12, last: 186.55, changePct: 2.91, currency: "USD", assetKey: "US:NVDA" },
  { rank: 2, name: "Microsoft", ticker: "MSFT", exchange: "NASDAQ", country: "US", sector: "Software", marketCapUsd: 3.81e12, last: 512.4, changePct: 0.37, currency: "USD", assetKey: "US:MSFT" },
  { rank: 3, name: "Apple", ticker: "AAPL", exchange: "NASDAQ", country: "US", sector: "Hardware", marketCapUsd: 3.69e12, last: 248.32, changePct: 0.84, currency: "USD", assetKey: "US:AAPL" },
  { rank: 4, name: "Alphabet", ticker: "GOOGL", exchange: "NASDAQ", country: "US", sector: "Communication", marketCapUsd: 2.49e12, last: 205.64, changePct: -0.45, currency: "USD", assetKey: "US:GOOGL" },
  { rank: 5, name: "Amazon", ticker: "AMZN", exchange: "NASDAQ", country: "US", sector: "Retail", marketCapUsd: 2.45e12, last: 231.07, changePct: 1.12, currency: "USD", assetKey: "US:AMZN" },
  { rank: 6, name: "Meta Platforms", ticker: "META", exchange: "NASDAQ", country: "US", sector: "Communication", marketCapUsd: 1.77e12, last: 702.33, changePct: 1.67, currency: "USD", assetKey: "US:META" },
  { rank: 7, name: "Broadcom", ticker: "AVGO", exchange: "NASDAQ", country: "US", sector: "Semiconductors", marketCapUsd: 1.62e12, last: 344.1, changePct: 1.08, currency: "USD" },
  { rank: 8, name: "Saudi Aramco", ticker: "2222", exchange: "Tadawul", country: "SA", sector: "Energy", marketCapUsd: 1.58e12, last: 24.3, changePct: -0.2, currency: "SAR" },
  { rank: 9, name: "TSMC", ticker: "2330", exchange: "TWSE", country: "TW", sector: "Semiconductors", marketCapUsd: 1.31e12, last: 1_105, changePct: 0.91, currency: "TWD" },
  { rank: 10, name: "Tesla", ticker: "TSLA", exchange: "NASDAQ", country: "US", sector: "Autos", marketCapUsd: 1.1e12, last: 342.18, changePct: -3.12, currency: "USD", assetKey: "US:TSLA" },
  { rank: 11, name: "Berkshire Hathaway", ticker: "BRK.B", exchange: "NYSE", country: "US", sector: "Financials", marketCapUsd: 1.06e12, last: 491.2, changePct: 0.14, currency: "USD" },
  { rank: 12, name: "JPMorgan Chase", ticker: "JPM", exchange: "NYSE", country: "US", sector: "Banks", marketCapUsd: 0.8e12, last: 287.9, changePct: -0.22, currency: "USD", assetKey: "US:JPM" },
  { rank: 13, name: "Walmart", ticker: "WMT", exchange: "NASDAQ", country: "US", sector: "Retail", marketCapUsd: 0.79e12, last: 98.6, changePct: 0.41, currency: "USD" },
  { rank: 14, name: "Eli Lilly", ticker: "LLY", exchange: "NYSE", country: "US", sector: "Healthcare", marketCapUsd: 0.78e12, last: 823.5, changePct: -0.66, currency: "USD" },
  { rank: 15, name: "Tencent", ticker: "0700", exchange: "HKEX", country: "HK", sector: "Communication", marketCapUsd: 0.64e12, last: 548, changePct: 1.31, currency: "HKD" },
];
