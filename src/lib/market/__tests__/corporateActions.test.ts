import { describe, expect, it } from "vitest";
import { corporateActionsUrl, extractCorporateActions, type YahooChartEventsResponse } from "../corporateActions";

const DAY = 86_400;
const T0 = 1_640_995_200; // 1 Jan 2022 00:00 UTC
/** Chart harian dengan close konstan 1000, kecuali hari tertentu. */
function chart(days: number, overrides: Record<number, number>, events: NonNullable<NonNullable<YahooChartEventsResponse["chart"]>["result"]>[number]["events"], price = 1_000): YahooChartEventsResponse {
  const timestamp = Array.from({ length: days }, (_, i) => T0 + i * DAY + 2 * 3600);
  const close = timestamp.map((_, i) => overrides[i] ?? 1_000);
  return {
    chart: {
      result: [
        {
          meta: { currency: "IDR", regularMarketPrice: price },
          timestamp,
          indicators: { quote: [{ open: close, high: close.map((c) => c + 5), low: close.map((c) => c - 5), close, volume: close.map(() => 1e6) }] },
          events,
        },
      ],
      error: null,
    },
  };
}

describe("extractCorporateActions", () => {
  it("dividen: urutan terbaru, yield H-1, perubahan ex-date, TTM, yield, frekuensi, ex-date terakhir", () => {
    const days = 4 * 365;
    const ex = [200, 565, 930, 1295]; // ±setahun sekali
    const overrides: Record<number, number> = {};
    for (const i of ex) overrides[i] = 970; // turun 3% di ex-date
    const dividends = Object.fromEntries(ex.map((i, k) => [String(T0 + i * DAY), { amount: 20 + k * 5, date: T0 + i * DAY }]));
    const ca = extractCorporateActions(chart(days, overrides, { dividends }), 1_000);
    expect(ca.dividends).toHaveLength(4);
    expect(ca.dividends[0].amount).toBe(35);
    expect(ca.dividends[0].exDate).toBe(T0 + 1295 * DAY);
    expect(ca.dividends[0].yieldPct).toBe(3.5);
    expect(ca.dividends[0].exDateDropPct).toBe(-3);
    expect(ca.avgExDateDropPct).toBe(-3);
    // TTM: hanya ex-date 365 hari terakhir dari bar terakhir (hari ke-1459) → ex 1295 saja
    expect(ca.ttmDividend).toBe(35);
    expect(ca.dividendYieldPct).toBe(3.5);
    expect(ca.frequencyPerYear).toBe(1);
    expect(ca.lastExDate).toBe(T0 + 1295 * DAY);
    expect(ca.currency).toBe("IDR");
  });

  it("dividen semesteran → frekuensi 2; harga saat ini dari meta bila argumen kosong", () => {
    const ex = [100, 280, 465, 645, 830, 1010];
    const dividends = Object.fromEntries(ex.map((i) => [String(i), { amount: 10, date: T0 + i * DAY }]));
    const ca = extractCorporateActions(chart(1100, {}, { dividends }, 500), null);
    expect(ca.frequencyPerYear).toBe(2);
    expect(ca.ttmDividend).toBe(20);
    expect(ca.dividendYieldPct).toBe(4); // 20 / 500
  });

  it("stock split: tanggal & rasio, urut terbaru", () => {
    const splits = {
      a: { date: T0 + 300 * DAY, numerator: 5, denominator: 1, splitRatio: "5:1" },
      b: { date: T0 + 900 * DAY, numerator: 2, denominator: 1, splitRatio: "2:1" },
      bad: { date: T0, numerator: 0, denominator: 1 },
    };
    const ca = extractCorporateActions(chart(1000, {}, { splits }), 1_000);
    expect(ca.splits.map((s) => s.ratio)).toEqual(["2:1", "5:1"]);
    expect(ca.dividends).toEqual([]);
    expect(ca.ttmDividend).toBeNull();
    expect(ca.dividendYieldPct).toBeNull();
    expect(ca.frequencyPerYear).toBe(0);
  });

  it("tanpa event / respons rusak → kosong secara jujur", () => {
    const empty = extractCorporateActions(chart(50, {}, undefined), 1_000);
    expect(empty).toMatchObject({ dividends: [], splits: [], ttmDividend: null, dividendYieldPct: null, frequencyPerYear: 0, lastExDate: null, avgExDateDropPct: null });
    expect(extractCorporateActions(null).dividends).toEqual([]);
    expect(extractCorporateActions({ chart: { result: null, error: { code: "Not Found" } } } as YahooChartEventsResponse).dividends).toEqual([]);
    // nominal negatif / tanpa tanggal diabaikan
    const junk = extractCorporateActions(chart(50, {}, { dividends: { x: { amount: -5, date: T0 }, y: { amount: 3 } } }), 1_000);
    expect(junk.dividends).toEqual([]);
  });

  it("URL chart 5Y dengan events=div,split", () => {
    const u = new URL(corporateActionsUrl("BBCA.JK"));
    expect(u.pathname).toBe("/v8/finance/chart/BBCA.JK");
    expect(u.searchParams.get("range")).toBe("5y");
    expect(u.searchParams.get("interval")).toBe("1d");
    expect(u.searchParams.get("events")).toBe("div,split");
  });
});
