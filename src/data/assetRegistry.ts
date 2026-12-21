/**
 * ASSET REGISTRY — metadata simbol (statis) + mapping provider eksternal.
 *
 * Harga TIDAK disimpan di metadata. Harga datang dari:
 *   - server: /api/market/quotes (Binance / Yahoo Finance)
 *   - fallback: FALLBACK_QUOTES (data mock Fase 1) jika provider gagal/limit/offline.
 */
import type { AssetMeta, LiveQuote, MarketCode, MarketScopeId } from "./types";

export const assetKey = (market: MarketCode, symbol: string) => `${market}:${symbol}`;

interface FallbackSeed {
  last: number;
  changePct: number;
  volume: number;
}

const FALLBACK_AS_OF = "2026-12-19T09:00:00.000Z";

const metas: AssetMeta[] = [];
const fallbacks: Record<string, LiveQuote> = {};

/** Daftarkan aset beserta harga fallback-nya. */
function meta(m: AssetMeta, fb: FallbackSeed): AssetMeta {
  const key = assetKey(m.market, m.symbol);
  const prevClose = fb.last / (1 + fb.changePct / 100);
  const d = Math.max(m.decimals, 2);
  fallbacks[key] = {
    key,
    last: fb.last,
    prevClose: Number(prevClose.toFixed(d)),
    change: Number((fb.last - prevClose).toFixed(d)),
    changePct: fb.changePct,
    volume: fb.volume,
    asOf: FALLBACK_AS_OF,
    source: "mock",
  };
  metas.push(m);
  return m;
}


// IDX → Yahoo `.JK`
meta({ symbol: "BBCA", name: "Bank Central Asia Tbk", market: "IDX", sector: "Financials · Banks", exchange: "IDX", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "BBCA.JK" }, { last: 9850, changePct: 1.03, volume: 84_210_500 });
meta({ symbol: "BBRI", name: "Bank Rakyat Indonesia (Persero) Tbk", market: "IDX", sector: "Financials · Banks", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "BBRI.JK" }, { last: 4320, changePct: -0.69, volume: 162_480_900 });
meta({ symbol: "BMRI", name: "Bank Mandiri (Persero) Tbk", market: "IDX", sector: "Financials · Banks", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "BMRI.JK" }, { last: 6175, changePct: 0.41, volume: 98_120_300 });
meta({ symbol: "BBNI", name: "Bank Negara Indonesia (Persero) Tbk", market: "IDX", sector: "Financials · Banks", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "BBNI.JK" }, { last: 4890, changePct: -1.21, volume: 54_330_100 });
meta({ symbol: "TLKM", name: "Telkom Indonesia (Persero) Tbk", market: "IDX", sector: "Infrastructure · Telco", exchange: "IDX", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "TLKM.JK" }, { last: 3140, changePct: 2.28, volume: 121_904_700 });
meta({ symbol: "ASII", name: "Astra International Tbk", market: "IDX", sector: "Industrials · Conglomerate", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "ASII.JK" }, { last: 5350, changePct: 0.94, volume: 41_702_000 });
meta({ symbol: "GOTO", name: "GoTo Gojek Tokopedia Tbk", market: "IDX", sector: "Technology · Internet", exchange: "IDX", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "GOTO.JK" }, { last: 68, changePct: -2.86, volume: 2_840_550_000 });
meta({ symbol: "ANTM", name: "Aneka Tambang Tbk", market: "IDX", sector: "Basic Materials · Metals", exchange: "IDX", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "ANTM.JK" }, { last: 1745, changePct: 4.18, volume: 210_440_800 });
meta({ symbol: "ADRO", name: "Alamtri Resources Indonesia Tbk", market: "IDX", sector: "Energy · Coal", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "ADRO.JK" }, { last: 2580, changePct: -1.53, volume: 76_118_200 });
meta({ symbol: "UNVR", name: "Unilever Indonesia Tbk", market: "IDX", sector: "Consumer Non-Cyclicals", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "UNVR.JK" }, { last: 1890, changePct: -0.53, volume: 22_904_100 });
meta({ symbol: "ICBP", name: "Indofood CBP Sukses Makmur Tbk", market: "IDX", sector: "Consumer Non-Cyclicals", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "ICBP.JK" }, { last: 11425, changePct: 0.66, volume: 9_802_400 });
meta({ symbol: "AMMN", name: "Amman Mineral Internasional Tbk", market: "IDX", sector: "Basic Materials · Metals", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "AMMN.JK" }, { last: 8700, changePct: 3.27, volume: 31_550_900 });
meta({ symbol: "BREN", name: "Barito Renewables Energy Tbk", market: "IDX", sector: "Infrastructure · Utilities", exchange: "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: "BREN.JK" }, { last: 7150, changePct: -2.05, volume: 18_210_600 });
meta({ symbol: "MDKA", name: "Merdeka Copper Gold Tbk", market: "IDX", sector: "Basic Materials · Metals", exchange: "IDX", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "MDKA.JK" }, { last: 2210, changePct: 5.24, volume: 143_870_300 });

// US → Yahoo
meta({ symbol: "AAPL", name: "Apple Inc.", market: "US", sector: "Technology · Hardware", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "AAPL" }, { last: 248.32, changePct: 0.84, volume: 52_410_300 });
meta({ symbol: "MSFT", name: "Microsoft Corporation", market: "US", sector: "Technology · Software", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "MSFT" }, { last: 512.4, changePct: 0.37, volume: 21_880_400 });
meta({ symbol: "NVDA", name: "NVIDIA Corporation", market: "US", sector: "Technology · Semiconductors", exchange: "NASDAQ", currency: "USD", decimals: 2, trending: true, provider: "yahoo", providerSymbol: "NVDA" }, { last: 186.55, changePct: 2.91, volume: 241_902_100 });
meta({ symbol: "TSLA", name: "Tesla, Inc.", market: "US", sector: "Consumer Cyclicals · Autos", exchange: "NASDAQ", currency: "USD", decimals: 2, trending: true, provider: "yahoo", providerSymbol: "TSLA" }, { last: 342.18, changePct: -3.12, volume: 118_440_700 });
meta({ symbol: "AMZN", name: "Amazon.com, Inc.", market: "US", sector: "Consumer Cyclicals · Retail", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "AMZN" }, { last: 231.07, changePct: 1.12, volume: 44_210_900 });
meta({ symbol: "GOOGL", name: "Alphabet Inc. Class A", market: "US", sector: "Communication Services", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "GOOGL" }, { last: 205.64, changePct: -0.45, volume: 29_118_600 });
meta({ symbol: "META", name: "Meta Platforms, Inc.", market: "US", sector: "Communication Services", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "META" }, { last: 702.33, changePct: 1.67, volume: 15_660_200 });
meta({ symbol: "JPM", name: "JPMorgan Chase & Co.", market: "US", sector: "Financials · Banks", exchange: "NYSE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "JPM" }, { last: 287.9, changePct: -0.22, volume: 9_402_800 });

// Crypto → Binance spot
meta({ symbol: "BTCUSDT", name: "Bitcoin / Tether", market: "CRYPTO", sector: "Layer 1", exchange: "Binance", currency: "USDT", decimals: 1, trending: true, provider: "binance", providerSymbol: "BTCUSDT" }, { last: 96420.5, changePct: 2.14, volume: 28_410 });
meta({ symbol: "ETHUSDT", name: "Ethereum / Tether", market: "CRYPTO", sector: "Layer 1 · Smart Contract", exchange: "Binance", currency: "USDT", decimals: 2, provider: "binance", providerSymbol: "ETHUSDT" }, { last: 3612.8, changePct: 3.45, volume: 412_905 });
meta({ symbol: "SOLUSDT", name: "Solana / Tether", market: "CRYPTO", sector: "Layer 1", exchange: "Binance", currency: "USDT", decimals: 2, trending: true, provider: "binance", providerSymbol: "SOLUSDT" }, { last: 212.36, changePct: 6.12, volume: 3_880_120 });
meta({ symbol: "BNBUSDT", name: "BNB / Tether", market: "CRYPTO", sector: "Exchange Token", exchange: "Binance", currency: "USDT", decimals: 2, provider: "binance", providerSymbol: "BNBUSDT" }, { last: 698.4, changePct: -0.82, volume: 520_330 });
meta({ symbol: "XRPUSDT", name: "XRP / Tether", market: "CRYPTO", sector: "Payments", exchange: "Binance", currency: "USDT", decimals: 4, provider: "binance", providerSymbol: "XRPUSDT" }, { last: 2.3418, changePct: -1.94, volume: 610_440_900 });
meta({ symbol: "DOGEUSDT", name: "Dogecoin / Tether", market: "CRYPTO", sector: "Meme", exchange: "Binance", currency: "USDT", decimals: 5, trending: true, provider: "binance", providerSymbol: "DOGEUSDT" }, { last: 0.31245, changePct: 8.31, volume: 2_904_118_000 });

// Commodities → Yahoo futures
meta({ symbol: "XAUUSD", name: "Gold Spot", market: "COMMODITIES", sector: "Precious Metals", exchange: "OTC", currency: "USD", decimals: 2, trending: true, provider: "yahoo", providerSymbol: "GC=F" }, { last: 2684.3, changePct: 0.58, volume: 182_400 });
meta({ symbol: "XAGUSD", name: "Silver Spot", market: "COMMODITIES", sector: "Precious Metals", exchange: "OTC", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "SI=F" }, { last: 31.42, changePct: 1.21, volume: 96_300 });
meta({ symbol: "WTI", name: "WTI Crude Oil", market: "COMMODITIES", sector: "Energy", exchange: "NYMEX", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "CL=F" }, { last: 71.84, changePct: -1.35, volume: 312_880 });
meta({ symbol: "BRENT", name: "Brent Crude Oil", market: "COMMODITIES", sector: "Energy", exchange: "ICE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "BZ=F" }, { last: 75.62, changePct: -1.18, volume: 254_100 });
meta({ symbol: "COAL", name: "Newcastle Coal", market: "COMMODITIES", sector: "Energy", exchange: "ICE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: null }, { last: 132.5, changePct: 0.76, volume: 8_420 });
meta({ symbol: "CPO", name: "Crude Palm Oil", market: "COMMODITIES", sector: "Agriculture", exchange: "Bursa Malaysia", currency: "MYR", decimals: 0, provider: "yahoo", providerSymbol: null }, { last: 4512, changePct: 1.45, volume: 41_200 });
meta({ symbol: "NICKEL", name: "LME Nickel", market: "COMMODITIES", sector: "Base Metals", exchange: "LME", currency: "USD", decimals: 0, provider: "yahoo", providerSymbol: null }, { last: 15820, changePct: -0.92, volume: 12_640 });

// FX → Yahoo `=X`
meta({ symbol: "USDIDR", name: "US Dollar / Rupiah", market: "FX", sector: "EM Asia", exchange: "OTC", currency: "IDR", decimals: 0, trending: true, provider: "yahoo", providerSymbol: "USDIDR=X" }, { last: 16245, changePct: 0.22, volume: 0 });
meta({ symbol: "EURUSD", name: "Euro / US Dollar", market: "FX", sector: "Majors", exchange: "OTC", currency: "USD", decimals: 4, provider: "yahoo", providerSymbol: "EURUSD=X" }, { last: 1.0842, changePct: -0.31, volume: 0 });
meta({ symbol: "USDJPY", name: "US Dollar / Yen", market: "FX", sector: "Majors", exchange: "OTC", currency: "JPY", decimals: 2, provider: "yahoo", providerSymbol: "USDJPY=X" }, { last: 152.37, changePct: 0.44, volume: 0 });
meta({ symbol: "GBPUSD", name: "Pound / US Dollar", market: "FX", sector: "Majors", exchange: "OTC", currency: "USD", decimals: 4, provider: "yahoo", providerSymbol: "GBPUSD=X" }, { last: 1.2715, changePct: -0.18, volume: 0 });
meta({ symbol: "AUDUSD", name: "Australian Dollar / US Dollar", market: "FX", sector: "Majors", exchange: "OTC", currency: "USD", decimals: 4, provider: "yahoo", providerSymbol: "AUDUSD=X" }, { last: 0.6531, changePct: 0.27, volume: 0 });

// Bonds (yield %) → Yahoo
meta({ symbol: "ID10Y", name: "Indonesia 10Y Government Bond Yield", market: "BONDS", sector: "Sovereign · EM", exchange: "OTC", currency: "%", decimals: 3, provider: "yahoo", providerSymbol: null }, { last: 6.842, changePct: -0.35, volume: 0 });
meta({ symbol: "US10Y", name: "US 10Y Treasury Yield", market: "BONDS", sector: "Sovereign · DM", exchange: "OTC", currency: "%", decimals: 3, trending: true, provider: "yahoo", providerSymbol: "^TNX" }, { last: 4.218, changePct: 0.62, volume: 0 });
meta({ symbol: "US2Y", name: "US 2Y Treasury Yield", market: "BONDS", sector: "Sovereign · DM", exchange: "OTC", currency: "%", decimals: 3, provider: "yahoo", providerSymbol: "2YY=F" }, { last: 4.105, changePct: 0.41, volume: 0 });
meta({ symbol: "JP10Y", name: "Japan 10Y JGB Yield", market: "BONDS", sector: "Sovereign · DM", exchange: "OTC", currency: "%", decimals: 3, provider: "yahoo", providerSymbol: null }, { last: 1.072, changePct: 1.13, volume: 0 });
meta({ symbol: "DE10Y", name: "Germany 10Y Bund Yield", market: "BONDS", sector: "Sovereign · DM", exchange: "OTC", currency: "%", decimals: 3, provider: "yahoo", providerSymbol: null }, { last: 2.364, changePct: -0.42, volume: 0 });

// World indices → Yahoo
meta({ symbol: "COMPOSITE", name: "IDX Composite (IHSG)", market: "INDEX", sector: "Indonesia", exchange: "IDX", currency: "IDR", decimals: 2, trending: true, provider: "yahoo", providerSymbol: "^JKSE" }, { last: 7245.18, changePct: 0.72, volume: 0 });
meta({ symbol: "LQ45", name: "IDX LQ45", market: "INDEX", sector: "Indonesia", exchange: "IDX", currency: "IDR", decimals: 2, provider: "yahoo", providerSymbol: "^JKLQ45" }, { last: 892.44, changePct: 0.85, volume: 0 });
meta({ symbol: "SPX", name: "S&P 500", market: "INDEX", sector: "United States", exchange: "CBOE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "^GSPC" }, { last: 6082.35, changePct: 0.48, volume: 0 });
meta({ symbol: "NDX", name: "Nasdaq 100", market: "INDEX", sector: "United States", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "^NDX" }, { last: 21640.12, changePct: 0.91, volume: 0 });
meta({ symbol: "DJI", name: "Dow Jones Industrial Average", market: "INDEX", sector: "United States", exchange: "NYSE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "^DJI" }, { last: 44215.6, changePct: 0.12, volume: 0 });
meta({ symbol: "N225", name: "Nikkei 225", market: "INDEX", sector: "Japan", exchange: "TSE", currency: "JPY", decimals: 2, provider: "yahoo", providerSymbol: "^N225" }, { last: 39480.25, changePct: -0.34, volume: 0 });
meta({ symbol: "HSI", name: "Hang Seng Index", market: "INDEX", sector: "Hong Kong", exchange: "HKEX", currency: "HKD", decimals: 2, provider: "yahoo", providerSymbol: "^HSI" }, { last: 20115.8, changePct: 1.26, volume: 0 });
meta({ symbol: "DAX", name: "DAX 40", market: "INDEX", sector: "Germany", exchange: "XETRA", currency: "EUR", decimals: 2, provider: "yahoo", providerSymbol: "^GDAXI" }, { last: 20340.1, changePct: -0.21, volume: 0 });
meta({ symbol: "SPY", name: "SPDR S&P 500 ETF Trust", market: "INDEX", sector: "United States · ETF", exchange: "NYSE Arca", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "SPY" }, { last: 606.71, changePct: 0.47, volume: 48_210_300 });
meta({ symbol: "QQQ", name: "Invesco QQQ Trust", market: "INDEX", sector: "United States · ETF", exchange: "NASDAQ", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "QQQ" }, { last: 527.18, changePct: 0.89, volume: 31_904_800 });
meta({ symbol: "DXY", name: "US Dollar Index", market: "INDEX", sector: "Currency Index", exchange: "ICE", currency: "USD", decimals: 2, provider: "yahoo", providerSymbol: "DX-Y.NYB" }, { last: 106.42, changePct: 0.15, volume: 0 });
/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export const ASSET_REGISTRY: readonly AssetMeta[] = metas;

export const REGISTRY_MAP: Record<string, AssetMeta> = Object.fromEntries(
  metas.map((m) => [assetKey(m.market, m.symbol), m]),
);

/** Harga cadangan (mock Fase 1). Dipakai saat render pertama & saat provider gagal. */
export const FALLBACK_QUOTES: Readonly<Record<string, LiveQuote>> = fallbacks;

export function getAssetMeta(market: string | null | undefined, symbol: string | null | undefined) {
  if (!market || !symbol) return undefined;
  return REGISTRY_MAP[assetKey(market.toUpperCase() as MarketCode, symbol.toUpperCase())];
}

export function getMetasByMarket(markets: readonly MarketCode[]) {
  return metas.filter((m) => markets.includes(m.market));
}

/** Pasar yang dicakup tiap scope untuk /api/market/quotes. */
export const SCOPE_MARKETS: Record<MarketScopeId, MarketCode[]> = {
  ALL: ["IDX", "US", "CRYPTO", "COMMODITIES", "FX", "BONDS", "INDEX"],
  IDX: ["IDX", "INDEX"],
  US: ["US", "INDEX"],
  CRYPTO: ["CRYPTO"],
  COMMODITIES: ["COMMODITIES"],
  FX: ["FX"],
  MACRO: ["INDEX", "BONDS", "FX"],
  BONDS: ["BONDS"],
};

export function getMetasForScope(scope: MarketScopeId) {
  return getMetasByMarket(SCOPE_MARKETS[scope]);
}
