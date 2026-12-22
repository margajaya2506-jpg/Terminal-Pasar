import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { comboLabel, evaluateComboSignal, returnPct, type ComboInput } from "../comboSignal";
import { runQuant } from "../engine";
import type { MoneyFlowSummary } from "../moneyFlow";

const mf = (p: Partial<MoneyFlowSummary> = {}): MoneyFlowSummary => ({
  score: 72,
  status: "AKUMULASI",
  cmf20: 0.2,
  obvTrend: "UP",
  obvDivergence: "NONE",
  vsaSignal: "STOPPING_VOLUME",
  relVol: 1.8,
  avgDailyTurnover: 1e10,
  priceChange20Pct: 6,
  reasons: [],
  ...p,
});
const input = (p: Partial<ComboInput> = {}): ComboInput => ({
  market: "IDX",
  moneyFlow: mf(),
  bias: "LONG",
  close: 1_100,
  ema20: 1_050,
  technicalScore: 70,
  mtfAlignment: "ALIGNED",
  assetReturn20Pct: 8,
  benchmarkReturn20Pct: 2,
  ...p,
});
const pillar = (r: ReturnType<typeof evaluateComboSignal>, id: string) => r.pillars.find((x) => x.id === id)!;

describe("evaluateComboSignal", () => {
  it("4/4 bila keempat pilar lolos; urutan pilar tetap", () => {
    const r = evaluateComboSignal(input());
    expect(r.score).toBe(4);
    expect(r.label).toBe("COMBO 4/4");
    expect(r.pillars.map((p) => p.id)).toEqual(["flow", "volume", "technical", "relativeStrength"]);
    expect(r.excessReturn20Pct).toBe(6);
  });

  it("3/4 bila volume tidak melonjak; PARSIAL dan LEMAH untuk skor lebih rendah", () => {
    const r = evaluateComboSignal(input({ moneyFlow: mf({ relVol: 1.2 }) }));
    expect([r.score, r.label, pillar(r, "volume").passed]).toEqual([3, "COMBO 3/4", false]);
    expect(evaluateComboSignal(input({ moneyFlow: mf({ relVol: 1, status: "NETRAL", score: 50 }) })).label).toBe("PARSIAL");
    expect(evaluateComboSignal(input({ moneyFlow: null, ema20: 1_200, benchmarkReturn20Pct: 20 })).label).toBe("LEMAH");
    expect([comboLabel(4), comboLabel(3), comboLabel(2), comboLabel(1), comboLabel(0)]).toEqual(["COMBO 4/4", "COMBO 3/4", "PARSIAL", "LEMAH", "LEMAH"]);
  });

  it("aliran uang lolos lewat status AKUMULASI atau skor ≥ 60", () => {
    expect(pillar(evaluateComboSignal(input({ moneyFlow: mf({ status: "NETRAL", score: 60 }) })), "flow").passed).toBe(true);
    expect(pillar(evaluateComboSignal(input({ moneyFlow: mf({ status: "NETRAL", score: 59 }) })), "flow").passed).toBe(false);
  });

  it("teknikal: close > EMA20, skor ≥ 60, bukan counter-trend; IDX wajib bias LONG", () => {
    expect(pillar(evaluateComboSignal(input({ ema20: 1_150 })), "technical").passed).toBe(false);
    expect(pillar(evaluateComboSignal(input({ technicalScore: 55 })), "technical").passed).toBe(false);
    expect(pillar(evaluateComboSignal(input({ mtfAlignment: "COUNTER_TREND" })), "technical").passed).toBe(false);
    expect(pillar(evaluateComboSignal(input({ bias: "SHORT" })), "technical").passed).toBe(false);
    expect(pillar(evaluateComboSignal(input({ market: "US", bias: "SHORT" })), "technical").passed).toBe(true);
  });

  it("pilar 4 default = proxy RS vs IHSG (jujur ditandai proxy)", () => {
    const up = pillar(evaluateComboSignal(input()), "relativeStrength");
    expect(up).toMatchObject({ label: "Proxy RS vs IHSG", passed: true, isProxy: true });
    const lag = pillar(evaluateComboSignal(input({ assetReturn20Pct: 1, benchmarkReturn20Pct: 3 })), "relativeStrength");
    expect(lag.passed).toBe(false);
    expect(lag.detail).toContain("selisih −2,0 pp");
    const none = pillar(evaluateComboSignal(input({ benchmarkReturn20Pct: null })), "relativeStrength");
    expect(none.passed).toBe(false);
    expect(none.detail).toMatch(/belum tersedia/);
  });

  it("override foreignNetBuy: pilar 4 memakai data asing nyata dan labelnya berubah", () => {
    const buy = pillar(evaluateComboSignal(input({ assetReturn20Pct: -5, foreignNetBuy: 12_500_000_000 })), "relativeStrength");
    expect(buy).toMatchObject({ label: "Foreign Net Buy", passed: true, isProxy: false });
    const sell = pillar(evaluateComboSignal(input({ foreignNetBuy: -1 })), "relativeStrength");
    expect(sell).toMatchObject({ label: "Foreign Net Buy", passed: false, isProxy: false });
    expect(pillar(evaluateComboSignal(input({ foreignNetBuy: null })), "relativeStrength").isProxy).toBe(true);
  });

  it("terintegrasi di runQuant dengan bar indeks acuan", () => {
    const mk = (n: number, start: number, slope: number, vol: number): OhlcBar[] => Array.from({ length: n }, (_, i) => ({ time: 1_790_000_000 + i * 86_400, open: start + i * slope - slope * 0.5, high: start + i * slope + 2, low: start + i * slope - slope - 2, close: start + i * slope, volume: vol }));
    const stock = mk(120, 1_000, 6, 5e6);
    const ihsg = mk(120, 7_000, 1, 1);
    const run = runQuant(stock, { market: "IDX", symbol: "TEST", decimals: 0 }, { benchmarkBars: ihsg })!;
    expect(run.combo.excessReturn20Pct).toBeCloseTo(returnPct(stock, 20)! - returnPct(ihsg, 20)!, 1);
    expect(run.combo.pillars.find((p) => p.id === "relativeStrength")!.passed).toBe(true);
    const noBench = runQuant(stock, { market: "IDX", symbol: "TEST", decimals: 0 })!;
    expect(noBench.combo.excessReturn20Pct).toBeNull();
  });
});
