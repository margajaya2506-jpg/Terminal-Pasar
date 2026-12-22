/**
 * MOCK DATA — konfigurasi tampilan & data kuant (masih mock).
 *
 * Fase 2: daftar aset + mapping provider ada di `assetRegistry.ts`,
 * harga live datang dari `/api/market/quotes` lewat `useMarketStore`.
 * Harga mock Fase 1 dipertahankan sebagai `FALLBACK_QUOTES` di registry.
 */
import { roundToTick } from "@/lib/quant/ticks";
import { ASSET_REGISTRY, FALLBACK_QUOTES, assetKey } from "./assetRegistry";
import type {
  AssetMeta,
  BacktestHorizon,
  ChartInterval,
  MarketBreadth,
  MarketCode,
  MarketMeta,
  MarketScope,
  MarketScopeId,
  OhlcRange,
  QuantGrade,
  QuantProfile,
  QuantSubScores,
  TradeBias,
  WatchlistGroup,
} from "./types";

export * from "./types";
export { assetKey } from "./assetRegistry";

/* ------------------------------------------------------------------ */
/* Metadata pasar                                                      */
/* ------------------------------------------------------------------ */

export const MARKET_META: Record<MarketCode, MarketMeta> = {
  IDX: { code: "IDX", label: "Bursa Efek Indonesia", badge: "IDX" },
  US: { code: "US", label: "US Equities", badge: "US" },
  CRYPTO: { code: "CRYPTO", label: "Crypto Spot", badge: "CRYPTO" },
  COMMODITIES: { code: "COMMODITIES", label: "Commodities", badge: "CMDTY" },
  FX: { code: "FX", label: "Foreign Exchange", badge: "FX" },
  BONDS: { code: "BONDS", label: "Government Bonds", badge: "BOND" },
  INDEX: { code: "INDEX", label: "World Indices", badge: "INDEX" },
};

/* ------------------------------------------------------------------ */
/* Watchlist                                                           */
/* ------------------------------------------------------------------ */

const keysOf = (markets: MarketCode[]) =>
  ASSET_REGISTRY.filter((a) => markets.includes(a.market)).map((a) => assetKey(a.market, a.symbol));

export const WATCHLIST_GROUPS: WatchlistGroup[] = [
  { id: "idx", title: "IDX STOCKS", markets: ["IDX"], assetKeys: keysOf(["IDX"]) },
  { id: "us", title: "US EQUITIES", markets: ["US"], assetKeys: keysOf(["US"]) },
  { id: "crypto", title: "CRYPTO SPOT", markets: ["CRYPTO"], assetKeys: keysOf(["CRYPTO"]) },
  { id: "commodities", title: "COMMODITIES", markets: ["COMMODITIES"], assetKeys: keysOf(["COMMODITIES"]) },
  { id: "fx-bonds", title: "FX & BONDS", markets: ["FX", "BONDS"], assetKeys: keysOf(["FX", "BONDS"]) },
  { id: "indices", title: "WORLD INDICES", markets: ["INDEX"], assetKeys: keysOf(["INDEX"]) },
];

export const DEFAULT_FAVORITES: string[] = [
  "IDX:BBCA",
  "IDX:TLKM",
  "US:NVDA",
  "CRYPTO:BTCUSDT",
  "COMMODITIES:XAUUSD",
  "INDEX:COMPOSITE",
];

/* ------------------------------------------------------------------ */
/* Quant profile (mock deterministik)                                  */
/* ------------------------------------------------------------------ */

const PATTERNS = {
  long: [
    { code: "CUP_HANDLE", label: "Cup & Handle" },
    { code: "HIGH_TIGHT_FLAG", label: "High Tight Flag" },
    { code: "ASC_TRIANGLE", label: "Ascending Triangle" },
    { code: "BULL_FLAG", label: "Bull Flag" },
    { code: "DOUBLE_BOTTOM", label: "Double Bottom" },
    { code: "VCP", label: "Volatility Contraction" },
    { code: "BREAKOUT_RETEST", label: "Breakout Retest" },
    { code: "INV_HEAD_SHOULDERS", label: "Inverse Head & Shoulders" },
  ],
  short: [
    { code: "BEAR_FLAG", label: "Bear Flag" },
    { code: "DESC_TRIANGLE", label: "Descending Triangle" },
    { code: "HEAD_SHOULDERS", label: "Head & Shoulders" },
  ],
} as const;

function hashString(input: string) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number) {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function roundPrice(a: Pick<AssetMeta, "market" | "decimals">, price: number) {
  return roundToTick(price, a.market, a.decimals);
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function gradeFromScore(score: number): QuantGrade {
  if (score >= 92) return "A+";
  if (score >= 85) return "A";
  if (score >= 78) return "A-";
  if (score >= 70) return "B+";
  if (score >= 62) return "B";
  if (score >= 55) return "B-";
  if (score >= 47) return "C+";
  return "C";
}

function quartileFromScore(score: number): 1 | 2 | 3 | 4 {
  if (score >= 72) return 4;
  if (score >= 60) return 3;
  if (score >= 48) return 2;
  return 1;
}

interface PricedMeta extends AssetMeta {
  last: number;
  changePct: number;
}

function buildQuantProfile(a: PricedMeta): QuantProfile {
  const key = assetKey(a.market, a.symbol);
  const rand = seededRandom(hashString(key));
  const bias: TradeBias = a.changePct < -1.5 ? "SHORT" : "LONG";
  const pool = bias === "LONG" ? PATTERNS.long : PATTERNS.short;
  const pattern = pool[Math.floor(rand() * pool.length)];

  const subScores: QuantSubScores = {
    trend: Math.round(clamp(45 + rand() * 50 + (bias === "LONG" ? a.changePct * 2 : -a.changePct * 2), 20, 98)),
    momentum: Math.round(clamp(40 + rand() * 55, 20, 98)),
    volume: Math.round(clamp(35 + rand() * 60, 20, 98)),
    volatility: Math.round(clamp(30 + rand() * 60, 20, 98)),
  };
  const score = Math.round(
    subScores.trend * 0.35 + subScores.momentum * 0.3 + subScores.volume * 0.2 + subScores.volatility * 0.15,
  );

  const baseRate = round(0.42 + rand() * 0.14, 3);
  const mlWinProb = round(clamp(baseRate + (score - 55) / 220 + rand() * 0.05, 0.35, 0.82), 3);

  const riskPct = 0.025 + rand() * 0.045;
  const riskReward = round(1.6 + rand() * 1.6, 2);
  const dir = bias === "LONG" ? 1 : -1;
  const entry = roundPrice(a, a.last * (1 + dir * rand() * 0.006));
  const stopLoss = roundPrice(a, entry * (1 - dir * riskPct));
  const target1 = roundPrice(a, entry + (entry - stopLoss) * riskReward);
  const realizedRR = round(Math.abs(target1 - entry) / Math.max(Math.abs(entry - stopLoss), 1e-9), 2);
  const expectedR = round(mlWinProb * realizedRR - (1 - mlWinProb), 2);

  const backtest: BacktestHorizon[] = (["1W", "1M", "3M", "6M"] as const).map((horizon, i) => ({
    horizon,
    winRate: round(clamp(baseRate + (rand() - 0.4) * 0.1 + i * 0.01, 0.3, 0.8), 3),
    avgReturnPct: round(dir * (0.6 + i * 1.8 + rand() * 1.5), 2),
    maxDrawdownPct: round(-(1.5 + i * 2.4 + rand() * 2), 2),
    samples: Math.round(420 - i * 85 - rand() * 40),
  }));

  const volMult = round(1.1 + rand() * 1.6, 1);
  const brief =
    bias === "LONG"
      ? `${pattern.label} terbentuk di timeframe harian. Harga bertahan di atas MA50 dengan volume ${volMult}× rata-rata 20 hari. Setup valid selama penutupan di atas stop loss; target pertama di area resistance terdekat.`
      : `${pattern.label} terkonfirmasi setelah gagal menembus resistance. Momentum melemah dan volume jual ${volMult}× rata-rata 20 hari. Setup batal jika harga menutup di atas level stop loss.`;

  return {
    assetKey: key,
    bias,
    pattern: { ...pattern, grade: gradeFromScore(score) },
    mlWinProb,
    baseRate,
    brief,
    levels: { entry, stopLoss, target1 },
    stats: {
      riskReward: realizedRR,
      expectedR,
      score,
      quartile: quartileFromScore(score),
      subScores,
    },
    backtest,
  };
}

/** Profil yang ditulis manual (override generator). */
const HANDCRAFTED_PROFILES: QuantProfile[] = [
  {
    assetKey: "IDX:BBCA",
    bias: "LONG",
    pattern: { code: "CUP_HANDLE", label: "Cup & Handle", grade: "B+" },
    mlWinProb: 0.634,
    baseRate: 0.512,
    brief:
      "Cup & Handle 14 minggu dengan handle dangkal (-4,8%). Harga kembali di atas MA50 dan MA200, volume breakout 1,6× rata-rata 20 hari. Asing net buy 5 hari beruntun. Setup valid selama penutupan di atas 9.475.",
    levels: { entry: 9875, stopLoss: 9475, target1: 10750 },
    stats: {
      riskReward: 2.19,
      expectedR: 1.02,
      score: 74,
      quartile: 4,
      subScores: { trend: 81, momentum: 72, volume: 68, volatility: 66 },
    },
    backtest: [
      { horizon: "1W", winRate: 0.548, avgReturnPct: 0.84, maxDrawdownPct: -2.1, samples: 412 },
      { horizon: "1M", winRate: 0.583, avgReturnPct: 2.67, maxDrawdownPct: -4.6, samples: 338 },
      { horizon: "3M", winRate: 0.612, avgReturnPct: 5.92, maxDrawdownPct: -7.8, samples: 251 },
      { horizon: "6M", winRate: 0.637, avgReturnPct: 9.41, maxDrawdownPct: -11.3, samples: 164 },
    ],
  },
];

/** Profil kuant mock, dihitung terhadap harga fallback. */
HANDCRAFTED_PROFILES.push({
  assetKey: "IDX:MDKA",
  bias: "LONG",
  pattern: { code: "HIGH_TIGHT_FLAG", label: "High Tight Flag", grade: "A+" },
  mlWinProb: 0.712,
  baseRate: 0.538,
  brief:
    "High Tight Flag: naik ±48% dalam 7 minggu lalu konsolidasi sempit 9 hari dengan volume mengering. Breakout hari ini disertai volume 2,4× rata-rata 20 hari. Setup valid selama penutupan di atas 2.080.",
  levels: { entry: 2220, stopLoss: 2080, target1: 2560 },
  stats: {
    riskReward: 2.43,
    expectedR: 1.44,
    score: 93,
    quartile: 4,
    subScores: { trend: 96, momentum: 94, volume: 91, volatility: 84 },
  },
  backtest: [
    { horizon: "1W", winRate: 0.574, avgReturnPct: 1.62, maxDrawdownPct: -3.4, samples: 188 },
    { horizon: "1M", winRate: 0.612, avgReturnPct: 5.18, maxDrawdownPct: -7.1, samples: 161 },
    { horizon: "3M", winRate: 0.643, avgReturnPct: 11.3, maxDrawdownPct: -12.6, samples: 122 },
    { horizon: "6M", winRate: 0.651, avgReturnPct: 17.9, maxDrawdownPct: -18.2, samples: 87 },
  ],
});

export const QUANT_PROFILES: Record<string, QuantProfile> = {
  ...Object.fromEntries(
    ASSET_REGISTRY.map((m) => {
      const key = assetKey(m.market, m.symbol);
      const fb = FALLBACK_QUOTES[key];
      return [key, buildQuantProfile({ ...m, last: fb.last, changePct: fb.changePct })];
    }),
  ),
  ...Object.fromEntries(HANDCRAFTED_PROFILES.map((p) => [p.assetKey, p])),
};

/**
 * Ambil profil kuant. Jika `livePrice` diberikan, level Entry/SL/TP diskalakan
 * ke harga live supaya tetap konsisten dengan quote terbaru (skor & probabilitas tetap mock).
 */
export function getQuantProfile(key: string, livePrice?: number): QuantProfile | undefined {
  const base = QUANT_PROFILES[key];
  const meta = ASSET_REGISTRY.find((m) => assetKey(m.market, m.symbol) === key);
  const fb = FALLBACK_QUOTES[key];
  if (!base || !meta || !fb || livePrice === undefined || !(livePrice > 0) || livePrice === fb.last) return base;
  const ratio = livePrice / fb.last;
  const scale = (v: number) => roundPrice(meta, v * ratio);
  return {
    ...base,
    levels: {
      entry: scale(base.levels.entry),
      stopLoss: scale(base.levels.stopLoss),
      target1: scale(base.levels.target1),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Market breadth                                                      */
/* ------------------------------------------------------------------ */

export const MARKET_BREADTH: Record<"IDX" | "US" | "CRYPTO", MarketBreadth> = {
  IDX: { market: "IDX", label: "IDX (900+ emiten)", advancers: 312, decliners: 268, unchanged: 241, newHighs: 18, newLows: 9, aboveMa50Pct: 46.2 },
  US: { market: "US", label: "NYSE + NASDAQ", advancers: 3_412, decliners: 2_786, unchanged: 214, newHighs: 162, newLows: 71, aboveMa50Pct: 58.7 },
  CRYPTO: { market: "CRYPTO", label: "Top 200 spot", advancers: 131, decliners: 62, unchanged: 7, newHighs: 14, newLows: 3, aboveMa50Pct: 67.5 },
};

/* ------------------------------------------------------------------ */
/* Scope halaman Markets                                               */
/* ------------------------------------------------------------------ */

export const MARKET_SCOPES: MarketScope[] = [
  {
    id: "ALL",
    label: "All markets",
    description: "Ringkasan lintas aset: benchmark, pulse pasar, setup kuantitatif, movers, emiten terbesar dunia, obligasi, makro, dan kalender.",
    sections: [
      { id: "all-benchmarks", title: "Benchmarks", subtitle: "Klik kartu untuk mengganti chart", kind: "benchmarks", span: "full" },
      { id: "all-pulse", title: "Market Breadth & Pulse", subtitle: "Naik vs turun dari simbol yang dipantau", kind: "pulse", span: "full" },
      { id: "all-setups", title: "Top Quant Setups", subtitle: "6 sinyal skor tertinggi lintas pasar", kind: "quantSetups", markets: ["IDX", "US", "CRYPTO", "COMMODITIES"], span: "twoThirds" },
      { id: "all-commodities", title: "Commodities", kind: "commodities", markets: ["COMMODITIES"], span: "third" },
      { id: "all-idx-movers", title: "IDX Stocks", kind: "movers", markets: ["IDX"], span: "third" },
      { id: "all-us-movers", title: "US Equities", kind: "movers", markets: ["US"], span: "third" },
      { id: "all-crypto-movers", title: "Crypto Spot", kind: "movers", markets: ["CRYPTO"], span: "third" },
      { id: "all-world-biggest", title: "World Biggest Companies", subtitle: "Berdasarkan market cap (USD)", kind: "worldBiggest", span: "full" },
      { id: "all-bond-yields", title: "Global Government Bond Yields", subtitle: "Overlay yield 12 negara · 10Y / 5Y / 1Y", kind: "bondYields", span: "full" },
      { id: "all-global-economy", title: "Global Economy · GDP Growth by Continent", subtitle: "GDP, CPI, 10Y yield, policy rate", kind: "globalEconomy", span: "full" },
      { id: "all-inflation-map", title: "Global Inflation Map", subtitle: "CPI YoY per negara", kind: "inflationMap", span: "full" },
      { id: "all-earnings-ipo", title: "Earnings & IPO Calendar", subtitle: "US & IDX", kind: "earningsIpo", markets: ["US", "IDX"], span: "full" },
      { id: "all-economic-calendar", title: "Economic Calendar & Consensus Accuracy", subtitle: "Rilis data utama vs consensus", kind: "economicCalendar", span: "full" },
    ],
  },
  {
    id: "IDX",
    label: "IDX",
    description: "Bursa Efek Indonesia: breadth, kalender earnings & IPO, filter sektor, dan screener lengkap.",
    sections: [
      { id: "idx-breadth", title: "IDX Market Breadth", subtitle: "Sesi berjalan", kind: "breadth", markets: ["IDX"], span: "third" },
      { id: "idx-earnings", title: "Earnings & IPO Calendar", subtitle: "Laporan keuangan & IPO BEI", kind: "earningsIpo", markets: ["IDX"], span: "twoThirds" },
      { id: "idx-sectors", title: "Sektor", kind: "sectorFilter", markets: ["IDX"], span: "full" },
      { id: "idx-screener", title: "Full IDX Screener", subtitle: "Klik baris untuk membuka detail", kind: "screener", markets: ["IDX"], span: "full" },
    ],
  },
  {
    id: "US",
    label: "US Equities",
    description: "Saham Amerika Serikat: breadth, kalender earnings & IPO, sektor, screener, dan emiten terbesar dunia.",
    sections: [
      { id: "us-breadth", title: "US Market Breadth", kind: "breadth", markets: ["US"], span: "third" },
      { id: "us-earnings", title: "Earnings & IPO Calendar", subtitle: "Earnings season & IPO NYSE/NASDAQ", kind: "earningsIpo", markets: ["US"], span: "twoThirds" },
      { id: "us-sectors", title: "Sektor", kind: "sectorFilter", markets: ["US"], span: "full" },
      { id: "us-screener", title: "US Equities Screener", kind: "screener", markets: ["US"], span: "full" },
      { id: "us-world-biggest", title: "World Biggest Companies", subtitle: "Berdasarkan market cap (USD)", kind: "worldBiggest", span: "full" },
    ],
  },
  {
    id: "CRYPTO",
    label: "Crypto",
    description: "Crypto spot: breadth, movers, kategori, dan screener.",
    sections: [
      { id: "crypto-breadth", title: "Crypto Breadth", kind: "breadth", markets: ["CRYPTO"], span: "third" },
      { id: "crypto-movers", title: "Crypto Movers", subtitle: "Gainers, losers, value, trending", kind: "movers", markets: ["CRYPTO"], span: "twoThirds" },
      { id: "crypto-sectors", title: "Kategori", kind: "sectorFilter", markets: ["CRYPTO"], span: "full" },
      { id: "crypto-screener", title: "Crypto Spot Screener", kind: "screener", markets: ["CRYPTO"], span: "full" },
    ],
  },
  {
    id: "COMMODITIES",
    label: "Commodities",
    description: "Energi, logam, dan agrikultur.",
    sections: [
      { id: "cmdty-board", title: "Commodities Board", kind: "commodities", markets: ["COMMODITIES"], span: "twoThirds" },
      { id: "cmdty-movers", title: "Commodity Movers", kind: "movers", markets: ["COMMODITIES"], span: "third" },
      { id: "cmdty-screener", title: "Commodities Screener", kind: "screener", markets: ["COMMODITIES"], span: "full" },
    ],
  },
  {
    id: "FX",
    label: "FX",
    description: "Pasangan mata uang utama dan Rupiah.",
    sections: [
      { id: "fx-board", title: "FX Board", kind: "board", markets: ["FX"], span: "twoThirds" },
      { id: "fx-movers", title: "FX Movers", kind: "movers", markets: ["FX"], span: "third" },
      { id: "fx-screener", title: "FX Screener", kind: "screener", markets: ["FX"], span: "full" },
    ],
  },
  {
    id: "MACRO",
    label: "Macro & Indices",
    description: "Benchmark, indeks dunia, kalender ekonomi, peta inflasi, ekonomi global, dan yield obligasi.",
    sections: [
      { id: "macro-benchmarks", title: "Benchmarks", subtitle: "Klik kartu untuk mengganti chart", kind: "benchmarks", span: "full" },
      { id: "macro-indices", title: "World Indices", kind: "indices", markets: ["INDEX"], span: "full" },
      { id: "macro-economic-calendar", title: "Economic Calendar & Consensus Accuracy", subtitle: "Rilis data utama vs consensus", kind: "economicCalendar", span: "full" },
      { id: "macro-inflation-map", title: "Global Inflation Map", subtitle: "CPI YoY per negara", kind: "inflationMap", span: "full" },
      { id: "macro-global-economy", title: "Global Economy · GDP Growth by Continent", subtitle: "GDP, CPI, 10Y yield, policy rate", kind: "globalEconomy", span: "full" },
      { id: "macro-bond-yields", title: "Global Government Bond Yields", subtitle: "Overlay yield 12 negara · 10Y / 5Y / 1Y", kind: "bondYields", span: "full" },
    ],
  },
  {
    id: "BONDS",
    label: "Gov Bonds",
    description: "Imbal hasil obligasi pemerintah 12 negara: overlay historis, perubahan, dan kuotasi.",
    sections: [
      { id: "bonds-yields", title: "Global Government Bond Yields", subtitle: "Overlay yield 12 negara · 10Y / 5Y / 1Y", kind: "bondYields", span: "full" },
      { id: "bonds-board", title: "Bond Quotes", subtitle: "Simbol obligasi di watchlist", kind: "board", markets: ["BONDS"], span: "full" },
    ],
  },
];

/** Kartu benchmark di strip Markets (urutan tampil). */
export const BENCHMARK_KEYS = [
  "INDEX:COMPOSITE",
  "INDEX:SPY",
  "INDEX:QQQ",
  "CRYPTO:BTCUSDT",
  "COMMODITIES:XAUUSD",
  "COMMODITIES:WTI",
  "INDEX:DXY",
  "FX:USDIDR",
  "BONDS:US10Y",
  "INDEX:N225",
] as const;

/** Label pendek kartu benchmark. */
export const BENCHMARK_LABELS: Record<string, string> = {
  "INDEX:COMPOSITE": "IHSG",
  "INDEX:SPY": "SPY",
  "INDEX:QQQ": "QQQ",
  "CRYPTO:BTCUSDT": "BTC",
  "COMMODITIES:XAUUSD": "Gold",
  "COMMODITIES:WTI": "WTI",
  "INDEX:DXY": "DXY",
  "FX:USDIDR": "USD/IDR",
  "BONDS:US10Y": "US 10Y",
  "INDEX:N225": "Nikkei 225",
};

/* ------------------------------------------------------------------ */
/* Statistik pasar tambahan (estimasi mock)                            */
/* ------------------------------------------------------------------ */

export interface MarketStats {
  /** Volume rata-rata 20 hari (unit sama dengan quote.volume). */
  avgVolume20: number;
  /** High 52 minggu (dalam harga fallback; diskalakan jika harga live berbeda jauh). */
  high52w: number;
}

/**
 * Estimasi deterministik untuk Rel Vol & 52W High sampai data historis lengkap tersedia.
 * Rel Vol = volume / avgVolume20.
 */
export const MARKET_STATS: Record<string, MarketStats> = Object.fromEntries(
  ASSET_REGISTRY.map((m) => {
    const key = assetKey(m.market, m.symbol);
    const fb = FALLBACK_QUOTES[key];
    const rand = seededRandom(hashString(`stats:${key}`));
    const relVolSeed = 0.55 + rand() * 1.9;
    const belowHighPct = m.trending ? rand() * 4 : rand() * 22;
    return [key, { avgVolume20: fb.volume > 0 ? fb.volume / relVolSeed : 0, high52w: fb.last * (1 + belowHighPct / 100) }];
  }),
);

export const MARKET_SCOPE_IDS = MARKET_SCOPES.map((s) => s.id);

export function getMarketScope(id: MarketScopeId): MarketScope {
  return MARKET_SCOPES.find((s) => s.id === id) ?? MARKET_SCOPES[0];
}

/* ------------------------------------------------------------------ */
/* Kategori pencarian (Command Palette)                                */
/* ------------------------------------------------------------------ */

export type SearchCategoryId = "ALL" | "IDX" | "US" | "CRYPTO" | "MACRO";

export const SEARCH_CATEGORIES: { id: SearchCategoryId; label: string; markets: MarketCode[] }[] = [
  { id: "ALL", label: "All", markets: ["IDX", "US", "CRYPTO", "COMMODITIES", "FX", "BONDS", "INDEX"] },
  { id: "IDX", label: "IDX", markets: ["IDX"] },
  { id: "US", label: "US", markets: ["US"] },
  { id: "CRYPTO", label: "Crypto", markets: ["CRYPTO"] },
  { id: "MACRO", label: "Macro", markets: ["INDEX", "FX", "BONDS", "COMMODITIES"] },
];

export const CHART_INTERVALS: ChartInterval[] = ["1m", "5m", "15m", "30m", "1H", "4H", "1D", "1W"];

export const OHLC_RANGES: OhlcRange[] = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"];
