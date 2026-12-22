import { describe, expect, it } from "vitest";
import type { OhlcResponse, QuantResponse } from "@/data/types";
import { getOhlc } from "../ohlcService";
import { getQuant } from "../quantService";
import { parseExtraKeys } from "../quotesService";
import {
  filterBinanceSymbols,
  mapYahooQuote,
  mergeResults,
  parseExchangeInfo,
  sanitizeQuery,
  searchRegistry,
  searchSymbols,
  type BinanceSymbolLite,
  type SearchResponse,
} from "../searchService";
import { decimalsForPrice, decimalsFromTick, dynamicMeta, normalizeSymbol, resolveAssetMeta } from "../symbols";
import { TTLCache } from "../ttlCache";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const YAHOO = {
  quotes: [
    { symbol: "BRIS.JK", shortname: "BANK SYARIAH INDONESIA", exchange: "JKT", quoteType: "EQUITY" },
    { symbol: "PLTR", longname: "Palantir Technologies Inc.", exchange: "NMS", exchDisp: "NASDAQ", quoteType: "EQUITY" },
    { symbol: "BBCA.JK", shortname: "Bank Central Asia", exchange: "JKT", quoteType: "EQUITY" },
    { symbol: "^FTSE", shortname: "FTSE 100", exchange: "FGI", quoteType: "INDEX" },
    { symbol: "EURUSD=X", shortname: "EUR/USD", exchange: "CCY", quoteType: "CURRENCY" },
    { symbol: "SI=F", shortname: "Silver", exchange: "CMX", quoteType: "FUTURE" },
    { symbol: "VOD.L", shortname: "Vodafone", exchange: "LSE", quoteType: "EQUITY" },
    { symbol: "BTC-USD", shortname: "Bitcoin USD", exchange: "CCC", quoteType: "CRYPTOCURRENCY" },
  ],
};
const EXCHANGE_INFO = {
  symbols: [
    { symbol: "PEPEUSDT", status: "TRADING", baseAsset: "PEPE", quoteAsset: "USDT", filters: [{ filterType: "PRICE_FILTER", tickSize: "0.00000001" }] },
    { symbol: "SOLUSDT", status: "TRADING", baseAsset: "SOL", quoteAsset: "USDT", filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01000000" }] },
    { symbol: "SOLBTC", status: "TRADING", baseAsset: "SOL", quoteAsset: "BTC", filters: [] },
    { symbol: "OLDUSDT", status: "BREAK", baseAsset: "OLD", quoteAsset: "USDT", filters: [] },
    { symbol: "BTCUSDT", status: "TRADING", baseAsset: "BTC", quoteAsset: "USDT", filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01000000" }] },
  ],
};

describe("resolver simbol dinamis", () => {
  it("normalisasi & validasi format", () => {
    expect(normalizeSymbol("IDX", "bris.jk")).toBe("BRIS");
    expect(normalizeSymbol("CRYPTO", "pepe")).toBe("PEPEUSDT");
    expect(normalizeSymbol("CRYPTO", "sol-usdt")).toBe("SOLUSDT");
    expect(normalizeSymbol("US", "brk.b")).toBe("BRK-B");
    expect(normalizeSymbol("FX", "EURUSD=X")).toBe("EURUSD");
    for (const [m, s] of [["IDX", "BRI"], ["IDX", "BB C"], ["US", "TOOLONGX"], ["CRYPTO", "<x>"], ["FX", "EUR"], ["COMMODITIES", "GOLD"], ["XYZ", "AAPL"]]) {
      expect(dynamicMeta(m, s), `${m}:${s}`).toBeNull();
    }
  });

  it("IDX → Yahoo .JK, desimal 0, IDR; US → Yahoo, USD; CRYPTO → Binance", () => {
    expect(dynamicMeta("IDX", "BRIS")).toMatchObject({ market: "IDX", symbol: "BRIS", providerSymbol: "BRIS.JK", provider: "yahoo", decimals: 0, currency: "IDR", dynamic: true });
    expect(dynamicMeta("US", "PLTR")).toMatchObject({ providerSymbol: "PLTR", decimals: 2, currency: "USD" });
    expect(dynamicMeta("CRYPTO", "PEPE")).toMatchObject({ symbol: "PEPEUSDT", provider: "binance", providerSymbol: "PEPEUSDT" });
    expect(dynamicMeta("FX", "EURUSD")).toMatchObject({ providerSymbol: "EURUSD=X" });
    expect(dynamicMeta("INDEX", "^FTSE")).toMatchObject({ providerSymbol: "^FTSE" });
    expect(dynamicMeta("COMMODITIES", "SI=F")).toMatchObject({ providerSymbol: "SI=F" });
  });

  it("registry selalu diutamakan, termasuk setelah normalisasi", () => {
    expect(resolveAssetMeta("IDX", "bbca.jk")).toMatchObject({ symbol: "BBCA", name: "Bank Central Asia Tbk" });
    expect(resolveAssetMeta("IDX", "BBCA")?.dynamic).toBeUndefined();
    expect(resolveAssetMeta("CRYPTO", "btc")?.dynamic).toBeUndefined();
    expect(resolveAssetMeta("IDX", "BRIS")?.dynamic).toBe(true);
  });

  it("desimal adaptif", () => {
    expect([decimalsFromTick("0.01000000"), decimalsFromTick("0.00000001"), decimalsFromTick("1.00000000")]).toEqual([2, 8, 0]);
    expect([decimalsForPrice(96_000), decimalsForPrice(150), decimalsForPrice(1.08), decimalsForPrice(0.08), decimalsForPrice(0.0000123)]).toEqual([2, 2, 4, 5, 8]);
  });

  it("quotes extra: valid saja, tanpa duplikat, maks. 30", () => {
    expect(parseExtraKeys("IDX:BRIS,US:PLTR,IDX:BRIS,IDX:BAD!,nope,CRYPTO:pepe").map((m) => `${m.market}:${m.symbol}`)).toEqual(["IDX:BRIS", "US:PLTR", "CRYPTO:PEPEUSDT"]);
    expect(parseExtraKeys(Array.from({ length: 40 }, (_, i) => `US:A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`).join(","))).toHaveLength(30);
  });
});

describe("pemetaan & filter", () => {
  it("Yahoo: .JK → IDX (tanpa .JK), NMS → US, ^ → INDEX, =X → FX, =F → COMMODITIES; bursa lain & crypto dibuang", () => {
    const mapped = YAHOO.quotes.map(mapYahooQuote);
    expect(mapped.map((r) => r && r.key)).toEqual(["IDX:BRIS", "US:PLTR", "IDX:BBCA", "INDEX:^FTSE", "FX:EURUSD", "COMMODITIES:SI=F", null, null]);
    expect(mapped[0]).toMatchObject({ symbol: "BRIS", name: "BANK SYARIAH INDONESIA", source: "yahoo" });
  });

  it("Binance: hanya TRADING & quote USDT; urutan base persis lalu prefix", () => {
    const list = parseExchangeInfo(EXCHANGE_INFO);
    expect(list.map((s) => s.symbol)).toEqual(["PEPEUSDT", "SOLUSDT", "BTCUSDT"]);
    expect(list[0].decimals).toBe(8);
    expect(filterBinanceSymbols(list, "sol").map((r) => r.key)).toEqual(["CRYPTO:SOLUSDT"]);
    expect(filterBinanceSymbols(list, "PEPEUSDT")[0]).toMatchObject({ decimals: 8, name: "PEPE / Tether" });
    expect(filterBinanceSymbols(list, "")).toEqual([]);
  });

  it("registry lokal & dedupe MARKET:SYMBOL (registry menang), filter kategori", () => {
    const local = searchRegistry("BBCA", "ALL");
    expect(local[0]).toMatchObject({ key: "IDX:BBCA", source: "registry" });
    const remote = YAHOO.quotes.map(mapYahooQuote).filter((x) => x !== null);
    const merged = mergeResults([local, remote], "ALL");
    expect(merged.filter((r) => r.key === "IDX:BBCA")).toHaveLength(1);
    expect(merged.find((r) => r.key === "IDX:BBCA")?.source).toBe("registry");
    expect(mergeResults([local, remote], "IDX").every((r) => r.market === "IDX")).toBe(true);
    expect(mergeResults([remote], "MACRO").map((r) => r.market).sort()).toEqual(["COMMODITIES", "FX", "INDEX"]);
  });

  it("query dibersihkan", () => {
    expect(sanitizeQuery("  bbca<script>  ")).toBe("bbcascript");
    expect(sanitizeQuery("^FTSE")).toBe("^FTSE");
    expect(sanitizeQuery("x".repeat(80))).toHaveLength(40);
  });
});

describe("searchSymbols", () => {
  const deps = (fetchImpl: (url: string) => Promise<Response>) => ({
    fetchImpl: (u: string) => fetchImpl(u),
    now: () => 0,
    cache: new TTLCache<SearchResponse>(() => 0),
    binanceCache: new TTLCache<BinanceSymbolLite[]>(() => 0),
  });

  it("gabungan registry + Yahoo + Binance, kategori ALL", async () => {
    const calls: string[] = [];
    const res = await searchSymbols("sol", "ALL", deps(async (u) => (calls.push(u), u.includes("exchangeInfo") ? json(EXCHANGE_INFO) : json(YAHOO))));
    expect(res.providers).toEqual({ yahoo: "ok", binance: "ok" });
    // SOLUSDT ada di registry → hasil Binance yang sama dideduplikasi, registry menang.
    expect(res.results.filter((r) => r.key === "CRYPTO:SOLUSDT").map((r) => r.source)).toEqual(["registry"]);
    expect(res.results.some((r) => r.key === "US:PLTR")).toBe(true);
    expect(calls.some((u) => u.includes("/v1/finance/search?q=sol&quotesCount=15&newsCount=0"))).toBe(true);
    expect(calls.some((u) => u.includes("/api/v3/exchangeInfo?permissions=SPOT"))).toBe(true);
  });

  it("kategori CRYPTO tidak memanggil Yahoo; IDX tidak memanggil Binance dan mencari juga q.JK", async () => {
    const calls: string[] = [];
    const f = async (u: string) => (calls.push(u), u.includes("exchangeInfo") ? json(EXCHANGE_INFO) : json(YAHOO));
    const c = await searchSymbols("pepe", "CRYPTO", deps(f));
    expect(c.providers.yahoo).toBe("skipped");
    expect(c.results.map((r) => r.key)).toEqual(["CRYPTO:PEPEUSDT"]);
    calls.length = 0;
    const i = await searchSymbols("bris", "IDX", deps(f));
    expect(i.providers.binance).toBe("skipped");
    expect(calls.filter((u) => u.includes("finance/search"))).toHaveLength(2);
    expect(i.results.every((r) => r.market === "IDX")).toBe(true);
    expect(i.results.filter((r) => r.key === "IDX:BRIS")).toHaveLength(1);
  });

  it("provider gagal/timeout → tetap hasil registry, tanpa melempar", async () => {
    const res = await searchSymbols("bbca", "ALL", { ...deps(async () => json({}, 403)), timeoutMs: 50 });
    expect(res.providers).toEqual({ yahoo: "error", binance: "error" });
    expect(res.results[0].key).toBe("IDX:BBCA");
    const hang = await searchSymbols("bbri", "ALL", {
      ...deps((u) => new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("timeout")), 10))),
      timeoutMs: 5,
    });
    expect(hang.results[0].key).toBe("IDX:BBRI");
  });

  it("exchangeInfo di-cache (6 jam) dan hasil pencarian di-cache", async () => {
    let n = 0;
    const d = deps(async (u) => (u.includes("exchangeInfo") && n++, u.includes("exchangeInfo") ? json(EXCHANGE_INFO) : json({ quotes: [] })));
    await searchSymbols("sol", "CRYPTO", d);
    await searchSymbols("pepe", "CRYPTO", d);
    const again = await searchSymbols("pepe", "CRYPTO", d);
    expect(n).toBe(1);
    expect(again.results[0].key).toBe("CRYPTO:PEPEUSDT");
  });
});

describe("ohlc & quant untuk ticker dinamis", () => {
  const NOW = Date.UTC(2026, 11, 22);
  const yahooChart = (n: number, sym: string) =>
    json({
      chart: {
        result: [
          {
            meta: { symbol: sym, regularMarketPrice: 4000 },
            timestamp: Array.from({ length: n }, (_, i) => NOW / 1000 - (n - i) * 86_400),
            indicators: { quote: [{ open: Array.from({ length: n }, (_, i) => 3000 + i * 3), high: Array.from({ length: n }, (_, i) => 3010 + i * 3), low: Array.from({ length: n }, (_, i) => 2990 + i * 3), close: Array.from({ length: n }, (_, i) => 3005 + i * 3 + Math.sin(i) * 20), volume: Array.from({ length: n }, () => 1e6) }] },
          },
        ],
      },
    });

  it("IDX:BRIS (di luar registry) → Yahoo BRIS.JK, status live", async () => {
    const urls: string[] = [];
    const res = (await getOhlc({ market: "IDX", symbol: "BRIS", interval: "1D", range: "1Y" }, { fetchImpl: async (u) => (urls.push(u), yahooChart(250, "BRIS.JK")), now: () => NOW, cache: new TTLCache<OhlcResponse>(() => NOW) }))!;
    expect(urls[0]).toContain("/v8/finance/chart/BRIS.JK");
    expect(res).toMatchObject({ key: "IDX:BRIS", status: "live", source: "yahoo", decimals: 0 });
    expect(res.bars).toHaveLength(250);
  });

  it("CRYPTO:PEPE → Binance PEPEUSDT dengan desimal adaptif", async () => {
    const urls: string[] = [];
    const kl = Array.from({ length: 50 }, (_, i) => [NOW - (50 - i) * 86_400_000, "0.0000120", "0.0000125", "0.0000118", "0.0000123", "1000", 0]);
    const res = (await getOhlc({ market: "CRYPTO", symbol: "pepe", interval: "1D", range: "3M" }, { fetchImpl: async (u) => (urls.push(u), json(kl)), now: () => NOW, cache: new TTLCache<OhlcResponse>(() => NOW) }))!;
    expect(urls[0]).toContain("symbol=PEPEUSDT");
    expect(res.key).toBe("CRYPTO:PEPEUSDT");
    expect(res.decimals).toBe(8);
  });

  it("provider gagal untuk ticker dinamis → unavailable tanpa harga karangan", async () => {
    const res = (await getOhlc({ market: "US", symbol: "PLTR", interval: "1D", range: "1Y" }, { fetchImpl: async () => json({}, 403), now: () => NOW, cache: new TTLCache<OhlcResponse>(() => NOW) }))!;
    expect(res).toMatchObject({ status: "unavailable", bars: [] });
  });

  it("quant dinamis: dihitung dari OHLC Yahoo; histori kurang → null", async () => {
    const q = await getQuant("IDX", "BRIS", { fetchImpl: async () => yahooChart(250, "BRIS.JK"), now: () => NOW, cache: new TTLCache<OhlcResponse>(() => NOW), quantCache: new TTLCache<QuantResponse>(() => NOW) });
    expect(q).toMatchObject({ key: "IDX:BRIS", status: "live", source: "engine", microstructure: { lotSize: 100, lotUnit: "lembar" } });
    expect(q!.profile.levels.entry % 5).toBe(0); // fraksi BEI pada harga ±3.700
    const none = await getQuant("IDX", "BRIS", { fetchImpl: async () => json({}, 403), now: () => NOW, cache: new TTLCache<OhlcResponse>(() => NOW), quantCache: new TTLCache<QuantResponse>(() => NOW) });
    expect(none).toBeNull();
    expect(await getQuant("IDX", "B!", {})).toBeNull();
  });
});
