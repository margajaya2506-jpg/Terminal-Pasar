import { describe, expect, it } from "vitest";
import { FALLBACK_QUOTES } from "@/data/assetRegistry";
import type { OhlcResponse } from "@/data/types";
import { generateFallbackOhlc } from "../fallbackOhlc";
import { clampYahooRange } from "../intervals";
import { getOhlc } from "../ohlcService";
import { TTLCache } from "../ttlCache";
import { BINANCE_KLINES, json, mockFetch, yahooChartFrom } from "./fixtures";

const NOW = Date.UTC(2026, 11, 20, 16, 0, 0);

function deps(handler: Parameters<typeof mockFetch>[0]) {
  const { fn, calls } = mockFetch(handler);
  return { calls, deps: { fetchImpl: fn, now: () => NOW, timeoutMs: 200, cache: new TTLCache<OhlcResponse>(() => NOW) } };
}

describe("getOhlc", () => {
  it("crypto → Binance klines dengan limit sesuai range", async () => {
    const { deps: d, calls } = deps(() => json(BINANCE_KLINES));
    const res = (await getOhlc({ market: "CRYPTO", symbol: "BTCUSDT", interval: "1D", range: "6M" }, d))!;
    expect(calls[0]).toBe("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=182");
    expect(res).toMatchObject({ key: "CRYPTO:BTCUSDT", status: "live", source: "binance", effectiveRange: "6M" });
    expect(res.bars).toHaveLength(2);
  });

  it("non-crypto 4H → Yahoo 60m lalu diagregasi", async () => {
    const h = 3600;
    const base = Math.floor(NOW / 1000 / (4 * h)) * 4 * h - 8 * h;
    const bars = Array.from({ length: 8 }, (_, i) => [base + i * h, 100 + i, 101 + i, 99 + i, 100.5 + i, 10] as [number, number, number, number, number, number]);
    const { deps: d, calls } = deps(() => json(yahooChartFrom(bars)));
    const res = (await getOhlc({ market: "IDX", symbol: "BBCA", interval: "4H", range: "1M" }, d))!;
    expect(calls[0]).toContain("/chart/BBCA.JK?range=1mo&interval=60m");
    expect(res.status).toBe("live");
    expect(res.bars).toHaveLength(2);
    expect(res.bars[0]).toMatchObject({ open: 100, high: 104, low: 99, close: 103.5, volume: 40 });
  });

  it("range intraday Yahoo dipersempit (1m maksimal 5D)", async () => {
    expect(clampYahooRange("1m", "6M")).toBe("5D");
    expect(clampYahooRange("15m", "1Y")).toBe("1M");
    expect(clampYahooRange("1D", "ALL")).toBe("ALL");
    const { deps: d, calls } = deps(() => json(yahooChartFrom([[NOW / 1000, 1, 1, 1, 1, 1]])));
    const res = (await getOhlc({ market: "US", symbol: "NVDA", interval: "1m", range: "6M" }, d))!;
    expect(calls[0]).toContain("range=5d&interval=1m");
    expect(res.effectiveRange).toBe("5D");
  });

  it("provider gagal → OHLC cadangan deterministik yang berakhir di harga terakhir", async () => {
    const fail = () => new Response("blocked", { status: 403 });
    const a = (await getOhlc({ market: "IDX", symbol: "BBCA", interval: "1D", range: "6M" }, deps(fail).deps))!;
    const b = (await getOhlc({ market: "IDX", symbol: "BBCA", interval: "1D", range: "6M" }, deps(fail).deps))!;
    expect(a.status).toBe("mock");
    expect(a.source).toBe("mock");
    expect(a.bars).toEqual(b.bars);
    expect(a.bars).toHaveLength(182);
    expect(a.bars.at(-1)!.close).toBe(FALLBACK_QUOTES["IDX:BBCA"].last);
    for (const bar of a.bars) {
      expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close));
      expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close));
    }
    const times = a.bars.map((x) => x.time);
    expect(times).toEqual([...times].sort((x, y) => x - y));
  });

  it("aset tanpa mapping tidak memanggil jaringan", async () => {
    const { deps: d, calls } = deps(() => json([]));
    const res = (await getOhlc({ market: "COMMODITIES", symbol: "CPO", interval: "1D", range: "1M" }, d))!;
    expect(calls).toHaveLength(0);
    expect(res.status).toBe("mock");
  });

  it("simbol dengan format tidak valid → null", async () => {
    for (const [market, symbol] of [["IDX", "ZZ!Z"], ["IDX", "TOOLONG"], ["US", "A B"], ["XYZ", "AAPL"], ["CRYPTO", "<script>"]]) {
      expect(await getOhlc({ market, symbol, interval: "1D", range: "1M" }, deps(() => json([])).deps)).toBeNull();
    }
  });

  it("generator cadangan: batas jumlah bar", () => {
    const base = { key: "CRYPTO:BTCUSDT", market: "CRYPTO" as const, decimals: 1, last: 96420.5, dailyVolume: 28_410, nowMs: NOW };
    expect(generateFallbackOhlc({ ...base, interval: "1W", range: "1M" })).toHaveLength(30);
    expect(generateFallbackOhlc({ ...base, interval: "1m", range: "ALL" })).toHaveLength(500);
  });
});
