import type { FetchLike } from "../http";

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** fetch tiruan: handler menerima URL dan mengembalikan Response (atau melempar). */
export function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: string[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push(url);
    return handler(url, init);
  };
  return { fn, calls };
}

/** fetch yang tidak pernah selesai kecuali dibatalkan lewat AbortSignal. */
export const hangingFetch: FetchLike = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

const DAY = 86_400;
/** 5 sesi harian BBCA, 14–18 Des 2026, bar jam 02:00 UTC (09:00 WIB). */
const t0 = Date.UTC(2026, 11, 14, 2, 0, 0) / 1000;
export const YAHOO_BBCA_CHART = {
  chart: {
    result: [
      {
        meta: {
          symbol: "BBCA.JK",
          regularMarketPrice: 8125,
          regularMarketVolume: 91_234_500,
          regularMarketDayHigh: 8150,
          regularMarketDayLow: 8025,
          regularMarketTime: t0 + 4 * DAY + 7 * 3600, // 18 Des 16:00 WIB
          gmtoffset: 25_200,
          chartPreviousClose: 7900,
        },
        timestamp: [t0, t0 + DAY, t0 + 2 * DAY, t0 + 3 * DAY, t0 + 4 * DAY],
        indicators: {
          quote: [
            {
              open: [7900, 7950, null, 7975, 8000],
              high: [7975, 8000, null, 8025, 8150],
              low: [7875, 7925, null, 7950, 8025],
              close: [7950, 7975, null, 8000, 8125],
              volume: [80_000_000, 75_500_000, null, 69_000_000, 91_234_500],
            },
          ],
        },
      },
    ],
    error: null,
  },
};

export const BINANCE_TICKERS = [
  {
    symbol: "BTCUSDT",
    lastPrice: "97000.10",
    priceChange: "1500.10",
    priceChangePercent: "1.571",
    openPrice: "95500.00",
    highPrice: "97500.00",
    lowPrice: "95000.00",
    volume: "12345.678",
    closeTime: Date.UTC(2026, 11, 20, 16, 0, 0),
  },
  {
    symbol: "ETHUSDT",
    lastPrice: "3700.55",
    priceChange: "-50.45",
    priceChangePercent: "-1.345",
    openPrice: "3751.00",
    highPrice: "3780.00",
    lowPrice: "3650.00",
    volume: "210000.5",
    closeTime: Date.UTC(2026, 11, 20, 16, 0, 0),
  },
];

/** Klines BTCUSDT 1D: [openTime, o, h, l, c, v, closeTime, ...] */
export const BINANCE_KLINES = [
  [Date.UTC(2026, 11, 18), "95000.0", "96500.0", "94500.0", "96000.0", "20000.5", Date.UTC(2026, 11, 18, 23, 59, 59)],
  [Date.UTC(2026, 11, 19), "96000.0", "97800.0", "95800.0", "97000.1", "18000.25", Date.UTC(2026, 11, 19, 23, 59, 59)],
];

/** Respons Yahoo generik dari daftar bar. */
export function yahooChartFrom(bars: Array<[number, number, number, number, number, number]>, price?: number) {
  return {
    chart: {
      result: [
        {
          meta: { regularMarketPrice: price ?? bars.at(-1)![4], gmtoffset: 0, regularMarketTime: bars.at(-1)![0] },
          timestamp: bars.map((b) => b[0]),
          indicators: {
            quote: [
              {
                open: bars.map((b) => b[1]),
                high: bars.map((b) => b[2]),
                low: bars.map((b) => b[3]),
                close: bars.map((b) => b[4]),
                volume: bars.map((b) => b[5]),
              },
            ],
          },
        },
      ],
      error: null,
    },
  };
}
