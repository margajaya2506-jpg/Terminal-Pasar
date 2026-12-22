import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { LONG_ONLY_WAIT_TEXT, isLongOnlyWait, replayProgressBars, setupToOrderPct } from "../setupPolicy";

describe("isLongOnlyWait", () => {
  it("saham IDX dengan bias SHORT otomatis → tunggu reversal", () => {
    expect(isLongOnlyWait("IDX", { bias: "SHORT" }, "AUTO")).toBe(true);
    expect(isLongOnlyWait("IDX", { bias: "SHORT" }, "LONG")).toBe(true);
    expect(LONG_ONLY_WAIT_TEXT).toBe("Downtrend · Tunggu Reversal (BEI LONG-only)");
  });
  it("SHORT manual, bias LONG, pasar lain, atau tanpa setup → kotak boleh tampil", () => {
    expect(isLongOnlyWait("IDX", { bias: "SHORT" }, "SHORT")).toBe(false);
    expect(isLongOnlyWait("IDX", { bias: "LONG" }, "AUTO")).toBe(false);
    expect(isLongOnlyWait("US", { bias: "SHORT" }, "AUTO")).toBe(false);
    expect(isLongOnlyWait("CRYPTO", { bias: "SHORT" }, "AUTO")).toBe(false);
    expect(isLongOnlyWait("IDX", null, "AUTO")).toBe(false);
  });
});

describe("replayProgressBars", () => {
  it("semua bar historis setelah candle acuan, tanpa filter waktu kunci", () => {
    const bars = [100, 200, 300, 400].map((time) => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 }) as OhlcBar);
    expect(replayProgressBars(bars, { anchorTime: 200 }).map((b) => b.time)).toEqual([300, 400]);
    expect(replayProgressBars(bars, { anchorTime: 400 })).toEqual([]);
  });
});

describe("setupToOrderPct", () => {
  it("LONG: SL% dan TP1% dari harga entry, dibulatkan 2 desimal", () => {
    expect(setupToOrderPct({ bias: "LONG", entry: 1_000, stopLoss: 965, target1: 1_062.5 })).toEqual({ slPct: 3.5, tpPct: 6.25 });
    expect(setupToOrderPct({ bias: "LONG", entry: 300, stopLoss: 290, target1: 320 })).toEqual({ slPct: 3.33, tpPct: 6.67 });
  });
  it("SHORT, entry tidak valid, atau level terbalik → null", () => {
    expect(setupToOrderPct({ bias: "SHORT", entry: 1_000, stopLoss: 1_030, target1: 950 })).toBeNull();
    expect(setupToOrderPct({ bias: "LONG", entry: 0, stopLoss: -1, target1: 1 })).toBeNull();
    expect(setupToOrderPct({ bias: "LONG", entry: 1_000, stopLoss: 1_010, target1: 1_050 })).toBeNull();
    expect(setupToOrderPct(null)).toBeNull();
  });
});
