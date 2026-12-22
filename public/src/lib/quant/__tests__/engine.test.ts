import { describe, expect, it } from "vitest";
import type { LiveQuote, OhlcResponse, QuantResponse } from "@/data/types";
import { TTLCache } from "@/lib/market/ttlCache";
import { buildQuantResponse, getQuant } from "@/lib/market/quantService";
import { runQuant, rankSubScores } from "../engine";
import { expectedR } from "../tripleBarrier";
import { barsFromCloses, trendCloses } from "./fixtures";

describe("Quant Engine", () => {
  const bars = barsFromCloses(trendCloses(250, 0.3, 9000, 0.8), 0.8);
  const run = runQuant(bars, { market: "IDX", symbol: "BBCA", decimals: 0 })!;

  it("menghasilkan QuantProfile lengkap dan konsisten", () => {
    const p = run.profile;
    expect(p.assetKey).toBe("IDX:BBCA");
    expect(p.bias).toBe("LONG");
    expect(p.levels.entry % 25).toBe(0);
    expect(p.levels.target1).toBeGreaterThan(p.levels.entry);
    expect(p.levels.stopLoss).toBeLessThan(p.levels.entry);
    expect(p.mlWinProb).toBeGreaterThanOrEqual(0.2);
    expect(p.mlWinProb).toBeLessThanOrEqual(0.82);
    expect(p.stats.expectedR).toBeCloseTo(expectedR(p.mlWinProb, p.stats.riskReward), 1);
    expect(p.backtest).toHaveLength(4);
    expect(run.cone!.points).toHaveLength(20);
    expect(run.microstructure).toEqual({ lotSize: 100, lotUnit: "lembar", tickSize: 25 });
  });

  it("brief menyebut parameter barrier, pola, dan sub-skor terkuat/terlemah", () => {
    const { strongest, weakest } = rankSubScores(run.profile.stats.subScores);
    expect(run.profile.brief).toContain("+2.50×ATR / −1.25×ATR");
    expect(run.profile.brief).toContain(run.pattern.label);
    for (const s of [...strongest, ...weakest]) expect(run.profile.brief).toContain(`${s.label} ${s.value}`);
  });

  it("deterministik", () => {
    expect(runQuant(bars, { market: "IDX", symbol: "BBCA", decimals: 0 })).toEqual(run);
  });

  it("bar < 30 → null", () => {
    expect(runQuant(bars.slice(0, 29), { market: "IDX", symbol: "BBCA", decimals: 0 })).toBeNull();
  });
});

describe("quantService", () => {
  const ohlc = (n: number, status: "live" | "mock" = "live"): OhlcResponse => ({
    key: "IDX:BBCA", market: "IDX", symbol: "BBCA", interval: "1D", range: "1Y", effectiveRange: "1Y",
    status, source: status === "live" ? "yahoo" : "mock", updatedAt: "x", bars: barsFromCloses(trendCloses(n, 0.2, 9000, 0.8)),
  });

  it("histori cukup → engine, status mengikuti OHLC", () => {
    const r = buildQuantResponse(ohlc(250), 0, 0)!;
    expect(r).toMatchObject({ key: "IDX:BBCA", status: "live", source: "engine", historyBars: 250 });
    expect(r.cone).toHaveLength(20);
    expect(r.cone20Pct.up1s).toBeGreaterThan(0);
    expect(r.atr).toBeGreaterThan(0);
  });

  it("histori < 30 bar → profil cadangan berstatus mock", () => {
    const r = buildQuantResponse(ohlc(12), 0, 0)!;
    expect(r).toMatchObject({ status: "mock", source: "fallback", historyBars: 12, cone: [] });
    expect(r.profile.assetKey).toBe("IDX:BBCA");
  });

  it("getQuant: provider gagal → OHLC cadangan (mock), lalu cache 5 menit", async () => {
    let now = Date.UTC(2026, 11, 21);
    let calls = 0;
    const deps = {
      fetchImpl: async () => {
        calls++;
        return new Response("blocked", { status: 403 });
      },
      now: () => now,
      cache: new TTLCache<OhlcResponse>(() => now),
      quantCache: new TTLCache<QuantResponse>(() => now),
    };
    const a = (await getQuant("idx", "bbca", deps))!;
    expect(a.status).toBe("mock");
    expect(a.source).toBe("engine");
    expect(a.historyBars).toBeGreaterThanOrEqual(250);
    const fetches = calls;
    now += 4 * 60_000;
    expect(await getQuant("IDX", "BBCA", deps)).toBe(a);
    expect(calls).toBe(fetches);
    expect(await getQuant("IDX", "ZZZZ", deps)).toBeNull();
    void ({} as LiveQuote);
  });
});
