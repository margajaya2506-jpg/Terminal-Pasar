import { describe, expect, it } from "vitest";
import type { OhlcBar, OhlcResponse } from "@/data/types";
import { nextHistoryRange, yahooMaxRange } from "@/lib/market/intervals";
import { getOhlc } from "@/lib/market/ohlcService";
import { TTLCache } from "@/lib/market/ttlCache";
import { json, mockFetch } from "@/lib/market/__tests__/fixtures";
import { binanceKlineStreamUrl, parseKlineMessage } from "@/lib/market/binanceStream";
import { INTERVAL_DEFAULT_RANGE, applyIntervalChange } from "../rangeInterval";
import { applyLiveBar, applyLiveBars, mergeOlderBars, olderEndTime } from "../history";
import { MAX_STREAM_CLOSED, nextStreamState } from "@/hooks/useBinanceStream";

const b = (time: number, close = 100): OhlcBar => ({ time, open: close, high: close + 1, low: close - 1, close, volume: 1 });
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);

describe("INTERVAL_DEFAULT_RANGE (Fase 8)", () => {
  it("range default lebih lebar agar chart intraday langsung terisi", () => {
    expect(INTERVAL_DEFAULT_RANGE).toEqual({ "1m": "5D", "5m": "1M", "15m": "1M", "30m": "1M", "1H": "6M", "4H": "1Y", "1D": "1Y", "1W": "5Y" });
  });
  it("ganti interval dengan range terlalu panjang → default baru", () => {
    expect(applyIntervalChange("5m", "5Y", NOW)).toEqual({ interval: "5m", range: "1M" });
    expect(applyIntervalChange("1m", "1Y", NOW)).toEqual({ interval: "1m", range: "5D" });
    expect(applyIntervalChange("1H", "6M", NOW)).toEqual({ interval: "1H", range: "6M" });
  });
});

describe("nextHistoryRange (auto-load Yahoo)", () => {
  it("naik satu tingkat sampai batas Yahoo per interval", () => {
    expect(yahooMaxRange("1m")).toBe("5D");
    expect(yahooMaxRange("1D")).toBe("ALL");
    expect(nextHistoryRange("1D", "1Y")).toBe("5Y");
    expect(nextHistoryRange("1D", "5Y")).toBe("ALL");
    expect(nextHistoryRange("1D", "ALL")).toBeNull();
    expect(nextHistoryRange("1m", "1D")).toBe("5D");
    expect(nextHistoryRange("1m", "5D")).toBeNull();
    expect(nextHistoryRange("5m", "5D")).toBe("1M");
    expect(nextHistoryRange("5m", "1M")).toBeNull();
    expect(nextHistoryRange("1H", "6M")).toBe("1Y");
    expect(nextHistoryRange("1H", "1Y")).toBeNull();
    expect(nextHistoryRange("1D", "YTD")).toBe("1Y");
  });
});

describe("mergeOlderBars / applyLiveBar", () => {
  it("prepend batch lama tanpa duplikasi timestamp, urut naik, bar yang tampil dipertahankan", () => {
    const current = [b(300, 30), b(400, 40), b(500, 50)];
    const older = [b(100, 10), b(200, 20), b(300, 999), b(200, 21)];
    const merged = mergeOlderBars(current, older);
    expect(merged.map((x) => x.time)).toEqual([100, 200, 300, 400, 500]);
    expect(merged.find((x) => x.time === 300)!.close).toBe(30);
    expect(merged.find((x) => x.time === 200)!.close).toBe(20);
    expect(mergeOlderBars(current, [])).toBe(current);
    expect(mergeOlderBars(current, [b(400)])).toBe(current);
    expect(olderEndTime(merged)).toBe(99);
    expect(olderEndTime([])).toBeNull();
  });

  it("candle live: timestamp sama → ganti, lebih baru → tambah, lebih lama → abaikan", () => {
    const bars = [b(100), b(200, 20)];
    expect(applyLiveBar(bars, { ...b(200, 25) }).map((x) => x.close)).toEqual([100, 25]);
    expect(applyLiveBar(bars, b(300, 30)).map((x) => x.time)).toEqual([100, 200, 300]);
    expect(applyLiveBar(bars, b(50))).toBe(bars);
    expect(applyLiveBar(bars, b(200, 20))).toBe(bars);
    expect(applyLiveBar(bars, null)).toBe(bars);
    expect(applyLiveBar([], b(1))).toEqual([]);
  });
});

describe("getOhlc endTime (histori lama Binance)", () => {
  const deps = (handler: Parameters<typeof mockFetch>[0]) => {
    const { fn, calls } = mockFetch(handler);
    return { calls, deps: { fetchImpl: fn, now: () => NOW, timeoutMs: 200, cache: new TTLCache<OhlcResponse>(() => NOW) } };
  };
  const kline = (tSec: number, c: number) => [tSec * 1000, String(c), String(c + 1), String(c - 1), String(c), "5", tSec * 1000 + 59_999];

  it("meneruskan endTime (ms) ke /api/v3/klines dan hanya mengembalikan candle ≤ endTime", async () => {
    const end = 1_790_000_000;
    const rows = [kline(end - 120, 10), kline(end - 60, 11), kline(end, 12), kline(end + 60, 13)];
    const { deps: d, calls } = deps(() => json(rows));
    const res = (await getOhlc({ market: "CRYPTO", symbol: "BTCUSDT", interval: "1m", range: "5D", endTime: end }, d))!;
    expect(calls[0]).toBe(`https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=1000&endTime=${end * 1000}`);
    expect(res.bars.map((x) => x.time)).toEqual([end - 120, end - 60, end]);
    expect(res).toMatchObject({ status: "live", source: "binance", endTime: end, hasMoreHistory: false });
  });

  it("batch penuh → hasMoreHistory true; digabung ke bar yang ada tanpa duplikasi", async () => {
    const first = 1_790_000_000;
    const rows = Array.from({ length: 1000 }, (_, i) => kline(first - (1000 - i) * 60 + 60, i)); // terakhir = first (duplikat)
    const { deps: d } = deps(() => json(rows));
    const res = (await getOhlc({ market: "CRYPTO", symbol: "BTCUSDT", interval: "1m", range: "5D", endTime: first }, d))!;
    expect(res.hasMoreHistory).toBe(true);
    const current = [b(first, 1), b(first + 60, 2)];
    const merged = mergeOlderBars(current, res.bars);
    expect(merged).toHaveLength(1000 + 1);
    expect(new Set(merged.map((x) => x.time)).size).toBe(merged.length);
    expect(merged.find((x) => x.time === first)!.close).toBe(1);
  });

  it("provider non-Binance atau Binance gagal → bars kosong, tidak pernah candle karangan", async () => {
    const yahoo = await getOhlc({ market: "IDX", symbol: "BBCA", interval: "1D", range: "1Y", endTime: 1_790_000_000 }, deps(() => json({})).deps);
    expect(yahoo).toMatchObject({ bars: [], status: "unavailable", hasMoreHistory: false });
    const fail = await getOhlc({ market: "CRYPTO", symbol: "BTCUSDT", interval: "1D", range: "1Y", endTime: 1_790_000_000 }, deps(() => new Response("x", { status: 451 })).deps);
    expect(fail).toMatchObject({ bars: [], status: "unavailable", hasMoreHistory: true });
  });
});

describe("Binance kline stream", () => {
  it("URL stream aman dan parsing pesan kline", () => {
    expect(binanceKlineStreamUrl("BTCUSDT", "1H")).toBe("wss://data-stream.binance.vision/ws/btcusdt@kline_1h");
    expect(binanceKlineStreamUrl("PEPEUSDT", "5m")).toBe("wss://data-stream.binance.vision/ws/pepeusdt@kline_5m");
    expect(binanceKlineStreamUrl("btc/usdt", "1m")).toBeNull();
    const msg = JSON.stringify({ e: "kline", s: "BTCUSDT", k: { t: 1_790_000_000_000, i: "1m", o: "100.5", h: "101", l: "99", c: "100.8", v: "12.5", x: false } });
    expect(parseKlineMessage(msg, "BTCUSDT")).toEqual({ time: 1_790_000_000, open: 100.5, high: 101, low: 99, close: 100.8, volume: 12.5 });
    expect(parseKlineMessage(msg, "ETHUSDT")).toBeNull();
    expect(parseKlineMessage("not json")).toBeNull();
    expect(parseKlineMessage({ e: "trade" })).toBeNull();
    expect(parseKlineMessage({ e: "kline", k: { t: 1, o: "1", h: "0", l: "2", c: "1" } })).toBeNull();
  });
});

describe("applyLiveBars + nextStreamState (candle stream yang sudah tutup)", () => {
  const b = (time: number, close: number): OhlcBar => ({ time, open: close, high: close + 1, low: close - 1, close, volume: 1 });
  const rest = [b(0, 10), b(60, 11), b(120, 12)];

  it("candle yang baru tutup memakai nilai final stream, candle di antaranya tidak hilang", () => {
    let st: { bar: OhlcBar | null; closed: OhlcBar[] } = { bar: null, closed: [] };
    for (const m of [b(120, 15), b(120, 9), b(180, 13), b(240, 14)]) st = nextStreamState(st, m);
    expect(st.closed.map((x) => [x.time, x.close])).toEqual([
      [120, 9],
      [180, 13],
    ]);
    const merged = applyLiveBars(rest, st.closed, st.bar);
    expect(merged.map((x) => [x.time, x.close])).toEqual([
      [0, 10],
      [60, 11],
      [120, 9],
      [180, 13],
      [240, 14],
    ]);
  });

  it("pesan lama diabaikan; batas memori MAX_STREAM_CLOSED", () => {
    const st = nextStreamState({ bar: b(180, 13), closed: [] }, b(120, 99));
    expect(st.bar!.time).toBe(180);
    let s2: { bar: OhlcBar | null; closed: OhlcBar[] } = { bar: null, closed: [] };
    for (let i = 0; i < MAX_STREAM_CLOSED + 10; i++) s2 = nextStreamState(s2, b(i * 60, i));
    expect(s2.closed).toHaveLength(MAX_STREAM_CLOSED);
    expect(applyLiveBars(rest, [], null)).toBe(rest);
  });
});
