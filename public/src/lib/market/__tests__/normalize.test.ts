import { describe, expect, it } from "vitest";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import { normalizeBinanceKlines, normalizeBinanceTicker } from "../providers/binance";
import { aggregateBars, normalizeYahooOhlc, normalizeYahooQuote } from "../providers/yahoo";
import { BINANCE_KLINES, BINANCE_TICKERS, YAHOO_BBCA_CHART } from "./fixtures";

const BBCA = REGISTRY_MAP["IDX:BBCA"];
const BTC = REGISTRY_MAP["CRYPTO:BTCUSDT"];

describe("normalisasi Binance", () => {
  it("ticker 24h → LiveQuote (string → number)", () => {
    expect(normalizeBinanceTicker(BINANCE_TICKERS[0], BTC)).toEqual({
      key: "CRYPTO:BTCUSDT",
      last: 97000.1,
      change: 1500.1,
      changePct: 1.571,
      prevClose: 95500,
      volume: 12345.678,
      high: 97500,
      low: 95000,
      asOf: "2026-12-20T16:00:00.000Z",
      source: "binance",
    });
  });

  it("ticker tidak valid → null", () => {
    expect(normalizeBinanceTicker({ ...BINANCE_TICKERS[0], lastPrice: "abc" }, BTC)).toBeNull();
    expect(normalizeBinanceTicker({ ...BINANCE_TICKERS[0], lastPrice: "0" }, BTC)).toBeNull();
  });

  it("klines → OhlcBar (waktu dalam detik)", () => {
    const bars = normalizeBinanceKlines(BINANCE_KLINES);
    expect(bars).toHaveLength(2);
    expect(bars[1]).toEqual({
      time: Date.UTC(2026, 11, 19) / 1000,
      open: 96000,
      high: 97800,
      low: 95800,
      close: 97000.1,
      volume: 18000.25,
    });
    expect(normalizeBinanceKlines({ code: -1121 })).toEqual([]);
    expect(normalizeBinanceKlines([["x"], [1, "a", "b"]])).toEqual([]);
  });
});

describe("normalisasi Yahoo", () => {
  it("chart → LiveQuote; prevClose = close sesi sebelumnya", () => {
    const q = normalizeYahooQuote(YAHOO_BBCA_CHART, BBCA)!;
    expect(q.key).toBe("IDX:BBCA");
    expect(q.last).toBe(8125);
    expect(q.prevClose).toBe(8000);
    expect(q.change).toBe(125);
    expect(q.changePct).toBeCloseTo(1.5625, 6);
    expect(q.volume).toBe(91_234_500);
    expect(q.high).toBe(8150);
    expect(q.source).toBe("yahoo");
  });

  it("meta.previousClose dipakai jika tersedia", () => {
    const withPrev = structuredClone(YAHOO_BBCA_CHART);
    Object.assign(withPrev.chart.result[0].meta, { previousClose: 7975 });
    expect(normalizeYahooQuote(withPrev, BBCA)!.prevClose).toBe(7975);
  });

  it("jika sesi hari ini belum ada bar, prevClose = close bar terakhir", () => {
    const stale = structuredClone(YAHOO_BBCA_CHART);
    stale.chart.result[0].meta.regularMarketTime += 86_400; // hari berikutnya
    expect(normalizeYahooQuote(stale, BBCA)!.prevClose).toBe(8125);
  });

  it("payload rusak / error → null", () => {
    expect(normalizeYahooQuote({}, BBCA)).toBeNull();
    expect(normalizeYahooQuote({ chart: { result: null, error: { code: "Not Found" } } }, BBCA)).toBeNull();
  });

  it("OHLC membuang baris null (hari libur)", () => {
    const bars = normalizeYahooOhlc(YAHOO_BBCA_CHART);
    expect(bars).toHaveLength(4);
    expect(bars.every((b) => Number.isFinite(b.close))).toBe(true);
  });

  it("agregasi 60m → 4H", () => {
    const h = 3600;
    const bars = [0, 1, 2, 3, 4].map((i) => ({ time: i * h, open: 10 + i, high: 12 + i, low: 9 + i, close: 11 + i, volume: 100 }));
    expect(aggregateBars(bars, 4 * h)).toEqual([
      { time: 0, open: 10, high: 15, low: 9, close: 14, volume: 400 },
      { time: 4 * h, open: 14, high: 16, low: 13, close: 15, volume: 100 },
    ]);
  });
});
