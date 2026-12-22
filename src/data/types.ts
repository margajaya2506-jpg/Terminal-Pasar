import type { ComboSignalResult } from "@/lib/quant/comboSignal";
import type { AraArbEvent } from "@/lib/quant/decisionGate";
import type { MoneyFlowSummary } from "@/lib/quant/moneyFlow";
/**
 * Tipe domain bersama (client & server).
 * Metadata simbol (statis) dipisah dari harga pasar (dinamis).
 */

/* ------------------------------------------------------------------ */
/* Pasar & scope                                                       */
/* ------------------------------------------------------------------ */

/** Kode pasar per aset (dipakai juga di URL query `m`). */
export type MarketCode = "IDX" | "US" | "CRYPTO" | "COMMODITIES" | "FX" | "BONDS" | "INDEX";

/** Scope halaman Markets (dipakai di URL query `scope`). */
export type MarketScopeId = "ALL" | "IDX" | "US" | "CRYPTO" | "COMMODITIES" | "FX" | "MACRO" | "BONDS";

export type ChartInterval = "1m" | "5m" | "15m" | "30m" | "1H" | "4H" | "1D" | "1W";

/** Rentang data OHLC (`range` di /api/market/ohlc). */
export type OhlcRange = "1D" | "5D" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "ALL";

export interface MarketMeta {
  code: MarketCode;
  label: string;
  badge: string;
}

/* ------------------------------------------------------------------ */
/* Metadata simbol (statis) & provider                                 */
/* ------------------------------------------------------------------ */

export type MarketProvider = "binance" | "yahoo";

export interface AssetMeta {
  symbol: string;
  name: string;
  market: MarketCode;
  sector: string;
  exchange: string;
  currency: string;
  /** Jumlah desimal saat menampilkan harga. */
  decimals: number;
  trending?: boolean;
  provider: MarketProvider;
  /**
   * Simbol di provider (mis. `BBCA.JK`, `^JKSE`, `BTCUSDT`, `GC=F`).
   * `null` = belum ada sumber publik gratis yang andal; aset ini selalu memakai fallback.
   */
  providerSymbol: string | null;
  /** `true` untuk ticker dari pencarian on-demand (di luar registry bawaan). */
  dynamic?: boolean;
}

/* ------------------------------------------------------------------ */
/* Harga (dinamis)                                                     */
/* ------------------------------------------------------------------ */

export type QuoteSource = "binance" | "yahoo" | "mock";

export interface LiveQuote {
  /** `MARKET:SYMBOL` */
  key: string;
  last: number;
  /** Perubahan absolut vs penutupan sebelumnya / 24 jam (crypto). */
  change: number;
  changePct: number;
  prevClose: number;
  volume: number;
  high?: number;
  low?: number;
  /** ISO timestamp harga dari provider (atau waktu fallback). */
  asOf: string;
  source: QuoteSource;
}

export type FeedStatus = "live" | "partial" | "mock";

export interface QuotesResponse {
  status: FeedStatus;
  updatedAt: string;
  scope: MarketScopeId;
  sources: { binance: boolean; yahoo: boolean };
  /** Kunci yang dilayani dari FALLBACK_QUOTES pada respons ini. */
  fallbackKeys: string[];
  quotes: Record<string, LiveQuote>;
}

export interface OhlcBar {
  /** Unix time (detik, UTC) awal candle. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OhlcResponse {
  key: string;
  market: MarketCode;
  symbol: string;
  interval: ChartInterval;
  range: OhlcRange;
  /** Rentang yang benar-benar dipakai provider (bisa dipersempit untuk intraday). */
  effectiveRange: OhlcRange;
  /** `unavailable` = ticker dinamis yang provider-nya gagal; tidak ada harga karangan untuk ticker di luar registry. */
  status: "live" | "mock" | "unavailable";
  source: QuoteSource;
  updatedAt: string;
  bars: OhlcBar[];
  /** Desimal harga (diisi untuk ticker dinamis, mis. crypto adaptif). */
  decimals?: number;
  /** Diisi untuk batch histori lama Binance: batas atas (Unix detik) yang diminta. */
  endTime?: number;
  /** Batch histori lama: `false` bila sudah mencapai awal histori provider (batch tidak penuh). */
  hasMoreHistory?: boolean;
}

/** Aset siap tampil = metadata + quote terbaru. */
export interface Asset extends AssetMeta {
  last: number;
  change: number;
  changePct: number;
  volume: number;
  quoteSource: QuoteSource;
  asOf: string;
}

/* ------------------------------------------------------------------ */
/* Quant (masih mock sampai fase ML)                                   */
/* ------------------------------------------------------------------ */

export type BacktestHorizonId = "1W" | "1M" | "3M" | "6M";

export type QuantGrade = "A+" | "A" | "A-" | "B+" | "B" | "B-" | "C+" | "C";

export type TradeBias = "LONG" | "SHORT";

export interface QuantSubScores {
  trend: number;
  momentum: number;
  volume: number;
  volatility: number;
}

export interface BacktestHorizon {
  horizon: BacktestHorizonId;
  /** 0–1 */
  winRate: number;
  avgReturnPct: number;
  maxDrawdownPct: number;
  samples: number;
}

export interface QuantProfile {
  assetKey: string;
  bias: TradeBias;
  pattern: { code: string; label: string; grade: QuantGrade };
  /** Probabilitas menang dari model ML (0–1). Masih mock. */
  mlWinProb: number;
  /** Base rate historis pola yang sama (0–1). */
  baseRate: number;
  brief: string;
  levels: { entry: number; stopLoss: number; target1: number };
  stats: {
    riskReward: number;
    expectedR: number;
    /** 0–100 */
    score: number;
    /** Kuartil skor di universe (4 = teratas). Dipakai tab "Q4". */
    quartile: 1 | 2 | 3 | 4;
    subScores: QuantSubScores;
  };
  backtest: BacktestHorizon[];
}

/* ------------------------------------------------------------------ */
/* Watchlist & halaman Markets                                         */
/* ------------------------------------------------------------------ */

export interface WatchlistGroup {
  id: string;
  title: string;
  markets: MarketCode[];
  assetKeys: string[];
}

export type WatchlistTab = "fav" | "q4" | "gainers" | "losers" | "trending";

export type MarketSectionKind =
  | "benchmarks"
  | "pulse"
  | "sectorFilter"
  | "commodities"
  | "worldBiggest"
  | "indices"
  | "breadth"
  | "quantSetups"
  | "movers"
  | "screener"
  | "board"
  | "bondYields"
  | "globalEconomy"
  | "inflationMap"
  | "earningsIpo"
  | "economicCalendar";

export type SectionSpan = "full" | "twoThirds" | "half" | "third";

export interface MarketSection {
  id: string;
  title: string;
  subtitle?: string;
  kind: MarketSectionKind;
  /** Pasar yang menjadi sumber data seksi ini. */
  markets?: MarketCode[];
  span: SectionSpan;
}

export interface MarketScope {
  id: MarketScopeId;
  label: string;
  description: string;
  sections: MarketSection[];
}

export interface MarketBreadth {
  market: MarketCode;
  label: string;
  advancers: number;
  decliners: number;
  unchanged: number;
  newHighs: number;
  newLows: number;
  /** % konstituen di atas MA50 */
  aboveMa50Pct: number;
}

/* ------------------------------------------------------------------ */
/* Quant Engine (Fase 5)                                               */
/* ------------------------------------------------------------------ */

export interface ConePointDto {
  time: number;
  step: number;
  p05: number;
  p16: number;
  p50: number;
  p84: number;
  p95: number;
}

export interface QuantResponse {
  key: string;
  /** `live` = dihitung dari OHLC provider; `mock` = dari OHLC cadangan / profil contoh. */
  status: "live" | "mock";
  /** `engine` = Quant Engine; `fallback` = profil contoh karena histori < 30 bar. */
  source: "engine" | "fallback";
  updatedAt: string;
  historyBars: number;
  profile: QuantProfile;
  cone: ConePointDto[];
  cone20Pct: { up1s: number; down1s: number };
  microstructure: { lotSize: number | null; lotUnit: string; tickSize: number };
  atr: number | null;
  /** Aliran uang dari OHLCV harian (proxy, bukan data broker); null bila histori kurang. */
  moneyFlow?: MoneyFlowSummary | null;
  /** Deteksi ARA/ARB BEI dari 3 bar harian terakhir (hanya IDX). */
  araArb?: { hasRecentAraArb: boolean; events: AraArbEvent[] } | null;
  /** Sinyal Combo 4-Way (pilar RS vs IHSG untuk IDX). */
  combo?: ComboSignalResult | null;
  diagnostics?: Record<string, number | string | null>;
}
