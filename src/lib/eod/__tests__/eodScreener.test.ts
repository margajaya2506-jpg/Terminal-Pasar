import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import type { Asset, LiveQuote, OhlcBar } from "@/data/types";
import { json, mockFetch } from "@/lib/market/__tests__/fixtures";
import { resolveAssetMeta } from "@/lib/market/symbols";
import { filterEodRows, mergeEodRows } from "../merge";
import { runEodScan, scanSymbol } from "../scan";
import { EMPTY_EOD, eodStampLabel, parseEodScreener, type EodItem, type EodScreenerData } from "../schema";

const item = (p: Partial<EodItem> = {}): EodItem => ({
  symbol: "BBCA",
  close: 9_000,
  changePct: 1.5,
  volume: 50_000_000,
  grade: "A",
  score: 80,
  bias: "LONG",
  pattern: "VCP",
  mlWinProb: 0.61,
  decisionStatus: "LAYAK",
  moneyFlowStatus: "AKUMULASI",
  cmf20: 0.18,
  relVol: 1.7,
  comboScore: 4,
  comboLabel: "COMBO 4/4",
  excessReturn20Pct: 3.2,
  avgDailyTurnover: 4e11,
  hasRecentAraArb: false,
  entry: 9_000,
  stopLoss: 8_775,
  target1: 9_450,
  ...p,
});
const data = (items: EodItem[]): EodScreenerData => ({ ...EMPTY_EOD, generatedAt: "2026-12-22T10:20:00.000Z", marketRegime: "NORMAL", totalScanned: items.length, totalSuccess: items.length, items });
const asset = (key: string, p: Partial<Asset> = {}): Asset => ({ ...REGISTRY_MAP[key], last: 0, change: 0, changePct: 0, volume: 0, quoteSource: "mock", asOf: "", ...p });

describe("skema eod-screener.json", () => {
  it("file awal di public/data valid dan kosong terstruktur", () => {
    const raw = JSON.parse(readFileSync("public/data/eod-screener.json", "utf8"));
    const parsed = parseEodScreener(raw)!;
    expect(parsed).toEqual(EMPTY_EOD);
    expect(eodStampLabel(parsed.generatedAt)).toBeNull();
  });

  it("menolak bentuk dasar yang salah dan membuang item rusak satu per satu", () => {
    expect(parseEodScreener(null)).toBeNull();
    expect(parseEodScreener({ items: "x" })).toBeNull();
    expect(parseEodScreener({ generatedAt: "bukan tanggal", items: [] })).toBeNull();
    const p = parseEodScreener({ ...data([item()]), items: [item(), { ...item(), symbol: "bbca" }, { ...item(), decisionStatus: "BELI" }, { ...item({ symbol: "BBRI" }), close: -1 }, { ...item({ symbol: "TLKM" }), comboScore: 9 }] })!;
    expect(p.items.map((i) => i.symbol)).toEqual(["BBCA", "TLKM"]);
    expect(p.items[1].comboScore).toBe(4);
    expect(p.marketRegime).toBe("NORMAL");
  });

  it("stempel waktu memakai tanggal WIB", () => {
    expect(eodStampLabel("2026-12-22T10:20:00.000Z")).toBe("EOD Scan · 22 Des 2026");
    expect(eodStampLabel("2026-12-22T18:30:00.000Z")).toBe("EOD Scan · 23 Des 2026");
  });
});

describe("mergeEodRows", () => {
  const metaFor = (s: string) => resolveAssetMeta("IDX", s);

  it("tanpa data EOD → baris sama dengan screener lama", () => {
    const rows = mergeEodRows([asset("IDX:BBCA", { last: 9_100 })], null, { includeExtras: true, metaFor });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ symbol: "BBCA", fromEod: false, decisionStatus: null, comboScore: null });
    expect(mergeEodRows([asset("IDX:BBCA")], data([]), { includeExtras: true, metaFor })[0].fromEod).toBe(false);
  });

  it("harga live diutamakan; tanpa quote live dipakai close EOD; skor/keputusan dari EOD", () => {
    const eod = data([item(), item({ symbol: "BBRI", close: 4_200, changePct: -0.5, score: 60, decisionStatus: "TUNGGU", comboScore: 2 })]);
    const rows = mergeEodRows(
      [asset("IDX:BBCA", { last: 9_125, changePct: 1.8, volume: 10, quoteSource: "yahoo" }), asset("IDX:BBRI", { last: 4_000, changePct: 3, quoteSource: "mock" }), asset("US:NVDA", { last: 120, quoteSource: "yahoo" })],
      eod,
      { includeExtras: false, metaFor },
    );
    const bbca = rows.find((r) => r.symbol === "BBCA")!;
    expect(bbca).toMatchObject({ last: 9_125, changePct: 1.8, priceSource: "live", score: 80, grade: "A", decisionStatus: "LAYAK", moneyFlowStatus: "AKUMULASI", comboScore: 4, relVol: 1.7, fromEod: true, quartile: 4 });
    const bbri = rows.find((r) => r.symbol === "BBRI")!;
    expect(bbri).toMatchObject({ last: 4_200, changePct: -0.5, priceSource: "eod", decisionStatus: "TUNGGU", quartile: 2 });
    expect(bbri.value).toBe(4_200 * 50_000_000);
    expect(rows.find((r) => r.symbol === "NVDA")).toMatchObject({ fromEod: false, priceSource: "live" });
  });

  it("universe EOD di luar registry ditambahkan untuk scope IDX, dengan quote live bila ada", () => {
    const eod = data([item({ symbol: "CUAN", close: 10_000, changePct: 4 }), item({ symbol: "PTRO", close: 3_000 })]);
    const live: Record<string, LiveQuote> = { "IDX:CUAN": { key: "IDX:CUAN", last: 10_250, change: 250, changePct: 6.6, prevClose: 9_615, volume: 5, asOf: "x", source: "yahoo" } };
    const rows = mergeEodRows([], eod, { includeExtras: true, liveQuotes: live, metaFor });
    expect(rows.map((r) => [r.symbol, r.last, r.priceSource, r.dynamic])).toEqual([
      ["CUAN", 10_250, "live", true],
      ["PTRO", 3_000, "eod", true],
    ]);
    expect(mergeEodRows([], eod, { includeExtras: false, metaFor })).toEqual([]);
  });

  it("filter Keputusan / Aliran Uang / Combo", () => {
    const eod = data([item(), item({ symbol: "BBRI", decisionStatus: "HINDARI", moneyFlowStatus: "DISTRIBUSI", comboScore: 1 }), item({ symbol: "TLKM", decisionStatus: "TUNGGU", moneyFlowStatus: "NETRAL", comboScore: 3 })]);
    const rows = mergeEodRows([asset("US:NVDA")], eod, { includeExtras: true, metaFor });
    const sym = (f: Parameters<typeof filterEodRows>[1]) => filterEodRows(rows, f).map((r) => r.symbol).sort();
    expect(sym({ decision: "ALL", flow: "ALL", combo: "ALL" })).toEqual(["BBCA", "BBRI", "NVDA", "TLKM"]);
    expect(sym({ decision: "LAYAK", flow: "ALL", combo: "ALL" })).toEqual(["BBCA"]);
    expect(sym({ decision: "ALL", flow: "DISTRIBUSI", combo: "ALL" })).toEqual(["BBRI"]);
    expect(sym({ decision: "ALL", flow: "ALL", combo: "GE3" })).toEqual(["BBCA", "TLKM"]);
    expect(sym({ decision: "ALL", flow: "ALL", combo: "EQ4" })).toEqual(["BBCA"]);
  });
});

describe("runEodScan (fetch tiruan)", () => {
  const bars = (n: number, start: number, slope: number, vol: number): Array<[number, number, number, number, number, number]> =>
    Array.from({ length: n }, (_, i) => [1_780_000_000 + i * 86_400, start + i * slope - slope / 2, start + i * slope + 3, start + i * slope - slope - 3, start + i * slope, vol]);
  const chart = (rows: ReturnType<typeof bars>) => ({
    chart: { result: [{ meta: { regularMarketPrice: rows.at(-1)![4] }, timestamp: rows.map((r) => r[0]), indicators: { quote: [{ open: rows.map((r) => r[1]), high: rows.map((r) => r[2]), low: rows.map((r) => r[3]), close: rows.map((r) => r[4]), volume: rows.map((r) => r[5]) }] } }], error: null },
  });

  it("IHSG + saham, toleran terhadap ticker gagal, hasil sesuai skema", async () => {
    const { fn, calls } = mockFetch((url) => {
      if (url.includes("%5EJKSE") || url.includes("^JKSE")) return json(chart(bars(250, 7_000, 2, 1)));
      if (url.includes("BBCA.JK")) return json(chart(bars(250, 8_000, 5, 6_000_000)));
      if (url.includes("TLKM.JK")) return json(chart(bars(250, 3_500, -2, 40_000_000)));
      return new Response("not found", { status: 404 });
    });
    const res = await runEodScan({ symbols: ["BBCA", "TLKM", "ZZZZ"], fetchImpl: fn, concurrency: 2, delayMs: 0, now: () => Date.parse("2026-12-22T10:20:00Z") });
    expect(calls.length).toBe(4);
    expect(res).toMatchObject({ source: "yahoo-eod", generatedAt: "2026-12-22T10:20:00.000Z", totalScanned: 3, totalSuccess: 2, failed: ["ZZZZ"], marketRegime: "NORMAL" });
    expect(res.benchmarkReturn20Pct).not.toBeNull();
    const parsed = parseEodScreener(JSON.parse(JSON.stringify(res)))!;
    expect(parsed.items).toHaveLength(2);
    const bbca = parsed.items.find((i) => i.symbol === "BBCA")!;
    expect(bbca.close).toBe(8_000 + 249 * 5);
    expect(["LAYAK", "TUNGGU", "HINDARI"]).toContain(bbca.decisionStatus);
    expect(bbca.comboScore).toBeGreaterThanOrEqual(0);
    expect(bbca.excessReturn20Pct).toBeGreaterThan(0);
    expect(parsed.items.find((i) => i.symbol === "TLKM")!.bias).toBe("SHORT");
  });

  it("scanSymbol: histori kurang → null", () => {
    const few: OhlcBar[] = Array.from({ length: 10 }, (_, i) => ({ time: i, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
    expect(scanSymbol("BBCA", few, { benchmarkBars: null, regime: null })).toBeNull();
  });
});
