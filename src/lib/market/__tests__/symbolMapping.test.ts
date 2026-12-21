import { describe, expect, it } from "vitest";
import {
  ASSET_REGISTRY,
  FALLBACK_QUOTES,
  REGISTRY_MAP,
  SCOPE_MARKETS,
  assetKey,
  getAssetMeta,
  getMetasForScope,
} from "@/data/assetRegistry";
import { binanceTickerUrl } from "../providers/binance";
import { yahooChartUrl } from "../providers/yahoo";

const mapping = (key: string) => {
  const m = REGISTRY_MAP[key];
  return m && { provider: m.provider, providerSymbol: m.providerSymbol };
};

describe("asset registry & symbol mapping", () => {
  it.each([
    ["IDX:BBCA", "yahoo", "BBCA.JK"],
    ["INDEX:COMPOSITE", "yahoo", "^JKSE"],
    ["US:NVDA", "yahoo", "NVDA"],
    ["CRYPTO:BTCUSDT", "binance", "BTCUSDT"],
    ["COMMODITIES:XAUUSD", "yahoo", "GC=F"],
    ["FX:USDIDR", "yahoo", "USDIDR=X"],
    ["BONDS:US10Y", "yahoo", "^TNX"],
  ])("%s → %s %s", (key, provider, providerSymbol) => {
    expect(mapping(key)).toEqual({ provider, providerSymbol });
  });

  it("semua saham IDX memakai sufiks .JK di Yahoo", () => {
    for (const m of ASSET_REGISTRY.filter((a) => a.market === "IDX")) {
      expect(m.provider).toBe("yahoo");
      expect(m.providerSymbol).toBe(`${m.symbol}.JK`);
    }
  });

  it("semua crypto memakai Binance dengan simbol pair USDT", () => {
    for (const m of ASSET_REGISTRY.filter((a) => a.market === "CRYPTO")) {
      expect(m.provider).toBe("binance");
      expect(m.providerSymbol).toMatch(/^[A-Z]+USDT$/);
    }
  });

  it("kunci aset unik dan setiap aset punya FALLBACK_QUOTES", () => {
    const keys = ASSET_REGISTRY.map((m) => assetKey(m.market, m.symbol));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(56);
    for (const k of keys) {
      expect(FALLBACK_QUOTES[k]).toMatchObject({ key: k, source: "mock" });
      expect(FALLBACK_QUOTES[k].last).toBeGreaterThan(0);
    }
  });

  it("aset tanpa sumber publik gratis ditandai providerSymbol null", () => {
    const noFeed = ASSET_REGISTRY.filter((m) => m.providerSymbol === null).map((m) => m.symbol).sort();
    expect(noFeed).toEqual(["COAL", "CPO", "DE10Y", "ID10Y", "JP10Y", "NICKEL"]);
  });

  it("getAssetMeta tidak peka huruf besar/kecil dan aman untuk input kosong", () => {
    expect(getAssetMeta("idx", "bbca")?.providerSymbol).toBe("BBCA.JK");
    expect(getAssetMeta(null, "BBCA")).toBeUndefined();
    expect(getAssetMeta("IDX", "XXXX")).toBeUndefined();
  });

  it("scope memilih pasar yang benar", () => {
    expect(getMetasForScope("CRYPTO").every((m) => m.market === "CRYPTO")).toBe(true);
    expect(getMetasForScope("ALL")).toHaveLength(ASSET_REGISTRY.length);
    expect(SCOPE_MARKETS.IDX).toContain("IDX");
  });

  it("URL provider di-encode dengan benar", () => {
    expect(yahooChartUrl("^JKSE", "5d", "1d")).toBe(
      "https://query1.finance.yahoo.com/v8/finance/chart/%5EJKSE?range=5d&interval=1d&includePrePost=false",
    );
    expect(yahooChartUrl("GC=F", "5d", "1d")).toContain("/chart/GC%3DF?");
    expect(decodeURIComponent(binanceTickerUrl(["BTCUSDT", "ETHUSDT"]))).toBe(
      'https://api.binance.com/api/v3/ticker/24hr?symbols=["BTCUSDT","ETHUSDT"]',
    );
  });
});
