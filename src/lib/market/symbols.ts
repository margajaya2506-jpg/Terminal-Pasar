/**
 * Resolver simbol: registry bawaan dulu, lalu ticker dinamis (on-demand) dengan validasi format ketat.
 * Dipakai server (ohlc, quant, quotes, search) dan client (deep link, metadata dari pencarian).
 */
import { assetKey, getAssetMeta } from "@/data/assetRegistry";
import type { AssetMeta, MarketCode } from "@/data/types";

/** Pola aman per pasar (setelah normalisasi huruf besar). Tidak ada karakter lain yang diterima. */
export const SYMBOL_PATTERNS: Partial<Record<MarketCode, RegExp>> = {
  IDX: /^[A-Z]{4}$/,
  US: /^[A-Z]{1,5}(-[A-Z]{1,2})?$/,
  CRYPTO: /^[A-Z0-9]{2,15}USDT$/,
  INDEX: /^\^?[A-Z0-9][A-Z0-9.\-]{0,11}$/,
  FX: /^[A-Z]{6}$/,
  COMMODITIES: /^[A-Z0-9]{1,6}=F$/,
};

const MAX_RAW_LEN = 24;

/** Normalisasi input pengguna/URL: huruf besar, buang `.JK`, tambah `USDT` untuk crypto, `BRK.B` → `BRK-B`. */
export function normalizeSymbol(market: MarketCode, raw: string): string {
  let s = raw.trim().toUpperCase();
  if (market === "IDX") s = s.replace(/\.JK$/, "");
  if (market === "US") s = s.replace(/\./g, "-");
  if (market === "FX") s = s.replace(/=X$/, "").replace("/", "");
  if (market === "CRYPTO") {
    s = s.replace(/[-/]/g, "");
    if (!s.endsWith("USDT")) s = `${s}USDT`;
  }
  return s;
}

export function isValidSymbol(market: MarketCode, symbol: string): boolean {
  const re = SYMBOL_PATTERNS[market];
  return !!re && symbol.length <= MAX_RAW_LEN && re.test(symbol);
}

/** Desimal harga crypto adaptif dari harga (BTC 2, ETH 2, DOGE 5, PEPE 8). */
export function decimalsForPrice(price: number): number {
  if (!(price > 0)) return 4;
  if (price >= 1000) return 2;
  if (price >= 1) return Math.min(4, 2 + (price < 10 ? 2 : price < 100 ? 1 : 0));
  const lead = Math.ceil(-Math.log10(price));
  return Math.min(8, lead + 3);
}

/** Desimal dari `tickSize` Binance, mis. "0.00010000" → 4, "1.00000000" → 0. */
export function decimalsFromTick(tick: string | number): number {
  const t = Number(tick);
  if (!(t > 0) || t >= 1) return 0;
  return Math.min(10, Math.round(-Math.log10(t)));
}

export const MARKET_CODES: MarketCode[] = ["IDX", "US", "CRYPTO", "COMMODITIES", "FX", "BONDS", "INDEX"];
export const isMarketCode = (m: string): m is MarketCode => (MARKET_CODES as string[]).includes(m);

/** Metadata ticker dinamis (tanpa I/O). `null` bila pasar/format tidak valid. */
export function dynamicMeta(marketRaw: string, symbolRaw: string, extra: Partial<Pick<AssetMeta, "name" | "exchange" | "decimals" | "sector">> = {}): AssetMeta | null {
  const market = marketRaw.toUpperCase();
  if (!isMarketCode(market) || symbolRaw.length > MAX_RAW_LEN) return null;
  const symbol = normalizeSymbol(market, symbolRaw);
  if (!isValidSymbol(market, symbol)) return null;
  const base = { symbol, market, name: extra.name ?? symbol, sector: extra.sector ?? "", dynamic: true as const };
  switch (market) {
    case "IDX":
      return { ...base, exchange: extra.exchange ?? "IDX", currency: "IDR", decimals: 0, provider: "yahoo", providerSymbol: `${symbol}.JK` };
    case "US":
      return { ...base, exchange: extra.exchange ?? "US", currency: "USD", decimals: extra.decimals ?? 2, provider: "yahoo", providerSymbol: symbol };
    case "CRYPTO":
      return { ...base, exchange: "Binance", currency: "USDT", decimals: extra.decimals ?? 4, provider: "binance", providerSymbol: symbol };
    case "INDEX":
      return { ...base, exchange: extra.exchange ?? "Index", currency: "", decimals: extra.decimals ?? 2, provider: "yahoo", providerSymbol: symbol };
    case "FX":
      return { ...base, exchange: "FX", currency: symbol.slice(3), decimals: extra.decimals ?? 4, provider: "yahoo", providerSymbol: `${symbol}=X` };
    case "COMMODITIES":
      return { ...base, exchange: extra.exchange ?? "Futures", currency: "USD", decimals: extra.decimals ?? 2, provider: "yahoo", providerSymbol: symbol };
    default:
      return null;
  }
}

/** Registry dulu (data lengkap + fallback), selain itu ticker dinamis yang valid. */
export function resolveAssetMeta(market: string | null | undefined, symbol: string | null | undefined): AssetMeta | null {
  if (!market || !symbol) return null;
  const reg = getAssetMeta(market, symbol);
  if (reg) return reg;
  const m = market.toUpperCase();
  if (!isMarketCode(m)) return null;
  const dyn = dynamicMeta(m, symbol);
  if (!dyn) return null;
  // Normalisasi bisa menghasilkan simbol registry (mis. "bbca.jk", "btc").
  return getAssetMeta(dyn.market, dyn.symbol) ?? dyn;
}

export const metaKey = (m: Pick<AssetMeta, "market" | "symbol">) => assetKey(m.market, m.symbol);
