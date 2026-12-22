import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { dssBressert } from "@/lib/ta/indicators";
import { PIVOT_RIGHT, analyzeCycleWindow, cyclePhase, cycleWindowTitle, dssCrossAt, formatCycleWindow, isCycleAlert } from "../cycleTracker";

const DAY = 86_400;
const T0 = 1_700_000_000;
const PERIOD = 45;
/** Siklus harga sinus periode 45 bar: lembah di i ≡ 33,75 (mod 45). */
function cycles(n: number, period = PERIOD, step = DAY): OhlcBar[] {
  return Array.from({ length: n }, (_, i) => {
    const c = 100 + 20 * Math.sin((2 * Math.PI * i) / period) + i * 0.02;
    return { time: T0 + i * step, open: c, high: c + 1, low: c - 1, close: c, volume: 1_000 };
  });
}
const troughsBefore = (bars: OhlcBar[], last: number) => {
  const out: number[] = [];
  for (let k = 5; k <= last - PIVOT_RIGHT; k++) {
    const l = bars[k].low;
    let ok = true;
    for (let j = k - 5; j <= k + PIVOT_RIGHT; j++) if (j !== k && (j < k ? bars[j].low < l : bars[j].low <= l)) ok = false;
    if (ok) out.push(k);
  }
  return out;
};

describe("analyzeCycleWindow", () => {
  it("hanya 1D (DCL 35–65) dan 1W (WCL 26–34); intraday null", () => {
    const bars = cycles(200);
    expect(analyzeCycleWindow(bars, "1D")).toMatchObject({ cycleType: "DCL", windowMin: 35, windowMax: 65 });
    expect(analyzeCycleWindow(cycles(200, 30, 7 * DAY), "1W")).toMatchObject({ cycleType: "WCL", windowMin: 26, windowMax: 34 });
    for (const iv of ["1m", "5m", "15m", "30m", "1H", "4H"] as const) expect(analyzeCycleWindow(bars, iv)).toBeNull();
  });

  it("cycle low terakhir = lembah siklus terakhir saat DSS ≤ 30", () => {
    const bars = cycles(200);
    const r = analyzeCycleWindow(bars, "1D")!;
    const troughs = troughsBefore(bars, 199);
    expect(r.source).toBe("dss");
    expect(r.lastCycleLowIndex).toBe(troughs[troughs.length - 1]);
    expect(dssBressert(bars).dss[r.lastCycleLowIndex]!).toBeLessThanOrEqual(30);
    expect(r.barsSinceLow).toBe(199 - r.lastCycleLowIndex);
    expect(r.lowPrice).toBe(bars[r.lastCycleLowIndex].low);
    expect(r.lowTime).toBe(bars[r.lastCycleLowIndex].time);
  });

  it("tanpa look-ahead: lembah baru baru diakui setelah 3 bar konfirmasi", () => {
    const bars = cycles(260);
    const full = analyzeCycleWindow(bars, "1D")!;
    const t = full.lastCycleLowIndex;
    const before = analyzeCycleWindow(bars.slice(0, t + PIVOT_RIGHT), "1D")!; // baru 2 bar setelah lembah
    expect(before.lastCycleLowIndex).toBeLessThan(t);
    const confirmed = analyzeCycleWindow(bars.slice(0, t + PIVOT_RIGHT + 1), "1D")!;
    expect(confirmed.lastCycleLowIndex).toBe(t);
    expect(confirmed.barsSinceLow).toBe(PIVOT_RIGHT);
    // hasil di bar k tidak berubah karena bar sesudahnya
    for (const k of [120, 150, 199]) {
      const a = analyzeCycleWindow(bars.slice(0, k + 1), "1D");
      const crashed = bars.slice(0, k + 1).concat(bars.slice(k + 1).map((b) => ({ ...b, low: 1, close: 2, high: 3, open: 2 })));
      expect(analyzeCycleWindow(crashed.slice(0, k + 1), "1D")).toEqual(a);
    }
  });

  it("cadangan: tanpa DSS (data pendek) memakai low terdalam yang sudah memantul", () => {
    const v = [50, 48, 46, 44, 42, 40, 38, 36, 34, 32, 30, 31, 33, 35, 37, 39, 41, 43, 45, 47];
    const bars = v.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 10 }));
    const r = analyzeCycleWindow(bars, "1D")!;
    expect(r.source).toBe("fallback");
    expect(r.lastCycleLowIndex).toBe(10);
    expect(r.barsSinceLow).toBe(9);
    expect(r.phase).toBe("EARLY");
    expect(r.dssValue).toBeNull();
    expect(analyzeCycleWindow(bars.slice(0, 11), "1D")).toBeNull(); // belum ada pantulan
  });

  it("fase dan label jendela", () => {
    expect(cyclePhase(20, 35, 65)).toBe("EARLY"); // < 21
    expect(cyclePhase(21, 35, 65)).toBe("MID");
    expect(cyclePhase(34, 35, 65)).toBe("MID");
    expect(cyclePhase(35, 35, 65)).toBe("LOW_WINDOW");
    expect(cyclePhase(65, 35, 65)).toBe("LOW_WINDOW");
    expect(cyclePhase(66, 35, 65)).toBe("EXTENDED");
    expect(cyclePhase(15, 26, 34)).toBe("EARLY"); // < 15,6
    expect(cyclePhase(16, 26, 34)).toBe("MID");
    const base = { lastCycleLowIndex: 1, lowTime: 0, lowPrice: 1, source: "dss" as const, dssValue: 25.4, dssCross: "CROSS_UP" as const };
    const dcl = { ...base, cycleType: "DCL" as const, barsSinceLow: 44, windowMin: 35, windowMax: 65, phase: "LOW_WINDOW" as const };
    expect(formatCycleWindow(dcl)).toBe("DCL · Bar 44 (Jendela 35–65)");
    expect(isCycleAlert(dcl)).toBe(true);
    const wcl = { ...base, cycleType: "WCL" as const, barsSinceLow: 29, windowMin: 26, windowMax: 34, phase: "LOW_WINDOW" as const };
    expect(formatCycleWindow(wcl)).toBe("WCL · Mgg 29 (Jendela 26–34)");
    expect(cycleWindowTitle(wcl)).toContain("Weekly Cycle Low: 29 minggu sejak cycle low terakhir");
    expect(cycleWindowTitle(dcl)).toContain("DSS baru memotong ke atas signal");
    expect(isCycleAlert({ ...dcl, phase: "MID" })).toBe(false);
  });

  it("dssCrossAt: naik, turun, netral, dan data kosong", () => {
    expect(dssCrossAt([20, 30], [25, 25], 1)).toBe("CROSS_UP");
    expect(dssCrossAt([80, 60], [70, 70], 1)).toBe("CROSS_DOWN");
    expect(dssCrossAt([40, 45], [30, 35], 1)).toBe("NEUTRAL");
    expect(dssCrossAt([null, 45], [30, 35], 1)).toBe("NEUTRAL");
  });
});
