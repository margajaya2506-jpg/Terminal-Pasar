import { describe, expect, it } from "vitest";
import { computeIndicator } from "@/lib/ta/catalog";
import type { OhlcBar } from "@/data/types";
import { MAIN_PANE_STRETCH, SUB_PANES, SUB_PANE_STRETCH, activeSubPaneCount, orderOutputsByPane, paneStretchFactors } from "../paneLayout";

const PANE_OF: Record<string, "overlay" | "rsi" | "macd" | "dss"> = { dss: "dss", rsi14: "rsi", macd: "macd", ema21: "overlay", sma50: "overlay" };
const outs = (ids: string[]) => ids.map((id) => ({ id, pane: PANE_OF[id] }));
const layout = (ids: string[]) => orderOutputsByPane(outs(ids)).map((p) => [p.output.id, p.paneIndex]);

describe("orderOutputsByPane", () => {
  it("urutan tetap sub-pane: RSI, MACD, DSS", () => {
    expect(SUB_PANES).toEqual(["rsi", "macd", "dss"]);
  });

  it("DSS dulu lalu RSI: RSI pane 1, DSS pane 2, diproses menaik", () => {
    expect(layout(["dss", "rsi14"])).toEqual([
      ["rsi14", 1],
      ["dss", 2],
    ]);
  });

  it("MACD dulu lalu RSI", () => {
    expect(layout(["macd", "rsi14"])).toEqual([
      ["rsi14", 1],
      ["macd", 2],
    ]);
  });

  it("DSS, MACD, RSI terbalik: 1, 2, 3", () => {
    expect(layout(["dss", "macd", "rsi14"])).toEqual([
      ["rsi14", 1],
      ["macd", 2],
      ["dss", 3],
    ]);
  });

  it("campuran overlay: overlay selalu pane 0 lebih dulu, urutan overlay dipertahankan", () => {
    expect(layout(["dss", "ema21", "rsi14", "sma50"])).toEqual([
      ["ema21", 0],
      ["sma50", 0],
      ["rsi14", 1],
      ["dss", 2],
    ]);
  });

  it("indeks pane yang diminta tidak pernah melompat (0..n berurutan tanpa celah)", () => {
    const orders = [["dss", "rsi14"], ["macd", "rsi14"], ["dss", "macd", "rsi14"], ["dss", "ema21", "rsi14"], ["dss"], ["macd", "dss"]];
    for (const ids of orders) {
      let maxPane = 0;
      for (const { paneIndex } of orderOutputsByPane(outs(ids))) {
        expect(paneIndex).toBeLessThanOrEqual(maxPane + 1); // LWC v5 tidak membuat pane di posisi salah
        maxPane = Math.max(maxPane, paneIndex);
      }
      expect(maxPane).toBe(activeSubPaneCount(outs(ids)));
    }
  });

  it("semua garis satu indikator (DSS + Signal + 80/20) mendapat pane yang sama", () => {
    const bars: OhlcBar[] = Array.from({ length: 120 }, (_, i) => {
      const c = 100 + 10 * Math.sin(i / 5);
      return { time: 1_700_000_000 + i * 86_400, open: c, high: c + 1, low: c - 1, close: c, volume: 10 };
    });
    const outputs = ["dss", "ema21", "macd", "rsi14"].map((id) => computeIndicator(id, bars)!);
    const placed = orderOutputsByPane(outputs);
    const dss = placed.find((p) => p.output.id === "dss")!;
    expect(dss.paneIndex).toBe(3);
    expect(dss.output.lines.map((l) => l.label)).toEqual(["DSS", "Signal"]);
    expect(dss.output.levels).toEqual([80, 20]);
    expect(placed.find((p) => p.output.id === "macd")!.output.lines).toHaveLength(3);
    expect(placed.map((p) => p.paneIndex)).toEqual([0, 1, 2, 3]);
    expect(activeSubPaneCount(outputs)).toBe(3);
  });
});

describe("paneStretchFactors", () => {
  const share = (f: number[]) => f.map((x) => x / f.reduce((a, b) => a + b, 0));

  it("rasio 0–3 sub-pane: 100%, 75/25, 60/20/20, 50/16,7×3", () => {
    expect(paneStretchFactors(0)).toEqual([1]);
    expect(paneStretchFactors(1)).toEqual([3, 1]);
    expect(paneStretchFactors(2)).toEqual([3, 1, 1]);
    expect(paneStretchFactors(3)).toEqual([3, 1, 1, 1]);
    expect(share(paneStretchFactors(1))).toEqual([0.75, 0.25]);
    expect(share(paneStretchFactors(2))).toEqual([0.6, 0.2, 0.2]);
    const s3 = share(paneStretchFactors(3));
    expect(s3[0]).toBe(0.5);
    for (const x of s3.slice(1)) expect(x).toBeCloseTo(1 / 6, 9);
  });

  it("semua sub-pane aktif (indeks ≥ 1) mendapat stretch factor identik", () => {
    expect(MAIN_PANE_STRETCH).toBe(3);
    expect(SUB_PANE_STRETCH).toBe(1);
    for (let n = 1; n <= 3; n++) {
      const f = paneStretchFactors(n);
      expect(f).toHaveLength(n + 1);
      expect(new Set(f.slice(1)).size).toBe(1);
      expect(f[0]).toBeGreaterThan(f[1]);
    }
  });

  it("input tidak valid dianggap 0 sub-pane", () => {
    expect(paneStretchFactors(-2)).toEqual([1]);
    expect(paneStretchFactors(Number.NaN)).toEqual([1]);
    expect(paneStretchFactors(2.7)).toEqual([3, 1, 1]);
  });
});
