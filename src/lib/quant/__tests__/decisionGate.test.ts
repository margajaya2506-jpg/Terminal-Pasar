import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { MIN_IDX_TURNOVER, araLimitPct, detectAraArb, evaluateDecision, type DecisionInput } from "../decisionGate";
import type { MoneyFlowSummary } from "../moneyFlow";

const mf = (p: Partial<MoneyFlowSummary> = {}): MoneyFlowSummary => ({
  score: 65,
  status: "AKUMULASI",
  cmf20: 0.12,
  obvTrend: "UP",
  obvDivergence: "NONE",
  vsaSignal: "NONE",
  relVol: 1,
  avgDailyTurnover: 15_000_000_000,
  priceChange20Pct: 3,
  reasons: [],
  ...p,
});
const good = (p: Partial<DecisionInput> = {}): DecisionInput => ({
  market: "IDX",
  setup: { bias: "LONG", autoBias: "LONG", entry: 1_000, stopLoss: 960, target1: 1_080 },
  mtfAlignment: "ALIGNED",
  moneyFlow: mf(),
  araArb: { hasRecentAraArb: false, events: [] },
  marketRegime: "NORMAL",
  ...p,
});
const sev = (r: ReturnType<typeof evaluateDecision>, id: string) => r.gates.find((g) => g.id === id)?.severity;
const day = (i: number, o: number, h: number, l: number, c: number): OhlcBar => ({ time: 1_790_000_000 + i * 86_400, open: o, high: h, low: l, close: c, volume: 1e6 });

describe("detectAraArb", () => {
  it("batas ARA per harga acuan: ≤ Rp200 35%, ≤ Rp5.000 25%, > Rp5.000 20%", () => {
    expect(araLimitPct(150)).toBe(35);
    expect(araLimitPct(1_000)).toBe(25);
    expect(araLimitPct(8_000)).toBe(20);
  });
  it("ARA mendekati batas, ARB −15%, candle terkunci; hanya 3 bar terakhir dan hanya IDX", () => {
    const base = [day(0, 1_000, 1_010, 990, 1_000), day(1, 1_000, 1_010, 990, 1_000), day(2, 1_000, 1_010, 990, 1_000)];
    const ara = detectAraArb([...base, day(3, 1_050, 1_245, 1_040, 1_240)], "IDX");
    expect(ara.hasRecentAraArb).toBe(true);
    expect(ara.events[0]).toMatchObject({ type: "ARA", changePct: 24, locked: false });
    const arb = detectAraArb([...base, day(3, 900, 900, 850, 850)], "IDX");
    expect(arb.events[0]).toMatchObject({ type: "ARB", changePct: -15 });
    const locked = detectAraArb([...base, day(3, 1_120, 1_120, 1_120, 1_120)], "IDX");
    expect(locked.events[0]).toMatchObject({ type: "ARA", locked: true });
    // > Rp5.000 batas 20%: +19% sudah mendekati ARA.
    expect(detectAraArb([day(0, 6_000, 6_000, 6_000, 6_000), day(1, 6_100, 7_150, 6_100, 7_140)], "IDX").hasRecentAraArb).toBe(true);
    // Event lebih tua dari 3 bar diabaikan.
    const old = [...base.slice(0, 1), day(1, 1_000, 1_250, 1_000, 1_250), day(2, 1_250, 1_260, 1_240, 1_250), day(3, 1_250, 1_260, 1_240, 1_250), day(4, 1_250, 1_260, 1_240, 1_250)];
    expect(detectAraArb(old, "IDX").hasRecentAraArb).toBe(false);
    expect(detectAraArb([...base, day(3, 1_050, 1_245, 1_040, 1_240)], "US").hasRecentAraArb).toBe(false);
  });
});

describe("evaluateDecision", () => {
  it("LAYAK bila semua gate lolos", () => {
    const r = evaluateDecision(good());
    expect(r.status).toBe("LAYAK");
    expect(r.gates.every((g) => g.passed)).toBe(true);
    expect(r.gates.map((g) => g.id)).toEqual(["direction", "mtf", "risk", "rr", "liquidity", "araArb", "moneyFlow", "regime"]);
    expect(r.riskPct).toBe(4);
    expect(r.rr).toBe(2);
  });

  it("IDX long-only: bias otomatis SHORT → HINDARI; override SHORT → HINDARI; counter-trend → TUNGGU", () => {
    const down = evaluateDecision(good({ setup: { bias: "SHORT", autoBias: "SHORT", entry: 1_000, stopLoss: 1_040, target1: 920 }, mtfAlignment: null }));
    expect(down.status).toBe("HINDARI");
    expect(sev(down, "direction")).toBe("block");
    const manualShort = evaluateDecision(good({ setup: { bias: "SHORT", autoBias: "LONG", entry: 1_000, stopLoss: 1_040, target1: 920 } }));
    expect(manualShort.status).toBe("HINDARI");
    const counter = evaluateDecision(good({ mtfAlignment: "COUNTER_TREND" }));
    expect(counter.status).toBe("TUNGGU");
    expect(sev(counter, "mtf")).toBe("warn");
    // Di luar IDX, SHORT boleh LAYAK.
    const usShort = evaluateDecision(good({ market: "US", setup: { bias: "SHORT", autoBias: "SHORT", entry: 100, stopLoss: 104, target1: 92 }, mtfAlignment: "ALIGNED" }));
    expect(usShort.status).toBe("LAYAK");
    expect(usShort.gates.some((g) => g.id === "direction" || g.id === "liquidity" || g.id === "araArb")).toBe(false);
  });

  it("risiko ke cut loss: ≤ 6% lolos, 6–8% TUNGGU, > 8% HINDARI", () => {
    expect(evaluateDecision(good({ setup: { bias: "LONG", entry: 1_000, stopLoss: 940, target1: 1_100 } })).status).toBe("LAYAK");
    const warn = evaluateDecision(good({ setup: { bias: "LONG", entry: 1_000, stopLoss: 930, target1: 1_100 } }));
    expect([warn.status, sev(warn, "risk")]).toEqual(["TUNGGU", "warn"]);
    const block = evaluateDecision(good({ setup: { bias: "LONG", entry: 1_000, stopLoss: 910, target1: 1_200 } }));
    expect([block.status, sev(block, "risk")]).toEqual(["HINDARI", "block"]);
  });

  it("R:R ke TP1 < 1,2× → TUNGGU", () => {
    const r = evaluateDecision(good({ setup: { bias: "LONG", entry: 1_000, stopLoss: 960, target1: 1_040 } }));
    expect(r.rr).toBe(1);
    expect([r.status, sev(r, "rr")]).toEqual(["TUNGGU", "warn"]);
  });

  it("likuiditas IDX < Rp2 M/hari → HINDARI; tanpa data → TUNGGU", () => {
    const thin = evaluateDecision(good({ moneyFlow: mf({ avgDailyTurnover: MIN_IDX_TURNOVER - 1 }) }));
    expect([thin.status, sev(thin, "liquidity")]).toEqual(["HINDARI", "block"]);
    expect(evaluateDecision(good({ moneyFlow: mf({ avgDailyTurnover: MIN_IDX_TURNOVER }) })).status).toBe("LAYAK");
    const noData = evaluateDecision(good({ moneyFlow: null }));
    expect([noData.status, sev(noData, "liquidity")]).toEqual(["TUNGGU", "warn"]);
  });

  it("ARA/ARB baru → TUNGGU; distribusi → TUNGGU, distribusi kuat → HINDARI", () => {
    const ara = evaluateDecision(good({ araArb: { hasRecentAraArb: true, events: [{ time: 1, type: "ARA", changePct: 24.5, locked: true }] } }));
    expect([ara.status, sev(ara, "araArb"), ara.hasRecentAraArb]).toEqual(["TUNGGU", "warn", true]);
    expect(evaluateDecision(good({ moneyFlow: mf({ status: "DISTRIBUSI", score: 35 }) })).status).toBe("TUNGGU");
    expect(evaluateDecision(good({ moneyFlow: mf({ status: "DISTRIBUSI", score: 20 }) })).status).toBe("HINDARI");
    // dailyBars dipakai bila araArb belum dihitung.
    const bars = [day(0, 1_000, 1_000, 1_000, 1_000), day(1, 1_000, 1_000, 850, 850)];
    expect(evaluateDecision(good({ araArb: undefined, dailyBars: bars })).hasRecentAraArb).toBe(true);
  });

  it("mode pasar: IHSG CRASH/BEARISH menahan LAYAK menjadi TUNGGU (IDX)", () => {
    expect(evaluateDecision(good({ marketRegime: "CRASH" })).status).toBe("TUNGGU");
    expect(evaluateDecision(good({ marketRegime: "BEARISH" })).status).toBe("TUNGGU");
    expect(evaluateDecision(good({ marketRegime: "CAUTIOUS" })).status).toBe("LAYAK");
    expect(evaluateDecision(good({ market: "US", marketRegime: "BEARISH" })).status).toBe("LAYAK");
  });
});
