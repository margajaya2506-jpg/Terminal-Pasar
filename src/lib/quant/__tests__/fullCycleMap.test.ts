import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { dssBressert } from "@/lib/ta/indicators";
import {
  CRYPTO_4YCL_ANCHORS,
  DCL_MIN_SPACING,
  PIVOT_RIGHT,
  WCL_MIN_SPACING,
  aggregateWeekly,
  analyzeFullCycleMap,
  assetClassForMarket,
  dclPillTitle,
  estimateBarsPerDay,
  fourYearPillTitle,
  fourYearSegments,
  fourYearStatusAt,
  formatDclPill,
  formatFourYearPill,
  formatWclPill,
  timeToLogical,
  weekStartOf,
  wclPillTitle,
} from "../cycleTracker";

const DAY = 86_400;
const WEEK = 7 * DAY;
const MON = Date.UTC(2021, 0, 4) / 1000; // Senin
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
/** Bar harian (opsional hanya hari kerja) dengan close `f(i)`. */
function daily(n: number, f: (i: number) => number, weekdays = false, start = MON): OhlcBar[] {
  const out: OhlcBar[] = [];
  for (let d = 0, i = 0; i < n; d++) {
    const t = start + d * DAY;
    const wd = new Date(t * 1000).getUTCDay();
    if (weekdays && (wd === 0 || wd === 6)) continue;
    const c = f(i);
    out.push({ time: t, open: c, high: c + 1, low: c - 1, close: c, volume: 100 });
    i++;
  }
  return out;
}
/** Siklus DCL 45 bar dengan Half Cycle Low di tengah. */
const dclSeries = (n = 400) => daily(n, (i) => 100 + 0.02 * i + 20 * Math.sin((2 * Math.PI * i) / 45) + 6 * Math.sin((2 * Math.PI * i) / 22.5 + Math.PI / 2));
/** Data harian hari kerja ~7 tahun dengan siklus mingguan ~30 minggu. */
const wclDaily = () => daily(1800, (i) => 100 + 0.01 * i + 10 * Math.sin((2 * Math.PI * i) / 45) + 25 * Math.sin((2 * Math.PI * i) / 150), true);

describe("analyzeFullCycleMap: cakupan timeframe", () => {
  it("null di intraday, aktif di 1D dan 1W", () => {
    const bars = dclSeries();
    for (const iv of ["1m", "5m", "15m", "30m", "1H", "4H"] as const) expect(analyzeFullCycleMap(bars, iv, "US")).toBeNull();
    expect(analyzeFullCycleMap(bars, "1D", "US")?.interval).toBe("1D");
    expect(analyzeFullCycleMap(aggregateWeekly(wclDaily()).bars, "1W", "US")?.interval).toBe("1W");
    expect(analyzeFullCycleMap(bars, "1W", "US")!.dcl).toBeNull(); // DCL/HCL hanya 1D
    expect(analyzeFullCycleMap(bars.slice(0, 1), "1D", "US")).toBeNull();
  });

  it("assetClassForMarket", () => {
    expect(["CRYPTO", "US", "IDX", "INDEX", "FX", "COMMODITIES"].map(assetClassForMarket)).toEqual(["CRYPTO", "US", "IDX", "MACRO", "MACRO", "MACRO"]);
  });
});

describe("DCL & HCL (1D)", () => {
  const bars = dclSeries();
  const m = analyzeFullCycleMap(bars, "1D", "US")!;
  const dcl = m.dcl!;

  it("seluruh DCL historis: swing low saat DSS ≤ 30, berjarak ≥ 28 bar", () => {
    expect(dcl.marks.map((x) => x.index)).toEqual([79, 124, 169, 214, 259, 304, 349, 394]);
    const dss = dssBressert(bars).dss;
    for (const [i, mk] of dcl.marks.entries()) {
      expect(dss[mk.index]!).toBeLessThanOrEqual(30);
      expect(mk.price).toBe(bars[mk.index].low);
      expect(mk.time).toBe(bars[mk.index].time);
      expect(mk.source).toBe("dss");
      expect(mk.barsFromPrev).toBe(i === 0 ? null : mk.index - dcl.marks[i - 1].index);
      if (i > 0) expect(mk.barsFromPrev!).toBeGreaterThanOrEqual(DCL_MIN_SPACING);
    }
  });

  it("HCL: low minor 22–38 bar setelah DCL dan lebih tinggi dari DCL", () => {
    expect(dcl.hcls.length).toBe(7);
    for (const h of dcl.hcls) {
      const d = [...dcl.marks].reverse().find((x) => x.index < h.index)!;
      expect(h.barsFromDcl).toBe(h.index - d.index);
      expect(h.barsFromDcl).toBeGreaterThanOrEqual(22);
      expect(h.barsFromDcl).toBeLessThanOrEqual(38);
      expect(h.price).toBeGreaterThan(d.price);
    }
  });

  it("proyeksi DCL berikutnya = [DCL terakhir + 35, + 65] dan status bar berjalan", () => {
    expect(dcl.projection.startIndex).toBe(394 + 35);
    expect(dcl.projection.endIndex).toBe(394 + 65);
    expect(dcl.projection.startTime).toBeGreaterThan(bars[399].time);
    expect(dcl.barsSinceLow).toBe(5);
    expect(dcl.phase).toBe("EARLY");
    expect(formatDclPill(dcl)).toBe("DCL · Bar 5/35–65");
    expect(dclPillTitle(dcl)).toContain("bukan sinyal pasti");
    expect(dclPillTitle(dcl)).toContain("DSS harian");
  });

  it("konsolidasi: dua swing low berdekatan (< 28 bar) hanya ditandai sekali (yang terendah)", () => {
    const base = dclSeries(200);
    const m1 = analyzeFullCycleMap(base, "1D", "US")!.dcl!.marks;
    for (let i = 1; i < m1.length; i++) expect(m1[i].index - m1[i - 1].index).toBeGreaterThanOrEqual(DCL_MIN_SPACING);
  });

  it("cadangan bila DSS belum oversold: low terdalam yang sudah memantul", () => {
    const v = [50, 48, 46, 44, 42, 40, 38, 36, 34, 32, 30, 31, 33, 35, 37, 39, 41, 43, 45, 47];
    const bars2 = v.map((c, i) => ({ time: MON + i * DAY, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 10 }));
    const d = analyzeFullCycleMap(bars2, "1D", "US")!.dcl!;
    expect(d.marks).toEqual([{ index: 10, time: bars2[10].time, price: 29.5, barsFromPrev: null, source: "fallback" }]);
  });
});

describe("Agregasi mingguan & WCL", () => {
  it("aggregateWeekly: Senin–Minggu UTC, OHLC & rentang indeks benar", () => {
    const bars = daily(15, (i) => 10 + i, true); // 3 minggu hari kerja
    const w = aggregateWeekly(bars);
    expect(w.bars).toHaveLength(3);
    expect(w.ranges).toEqual([[0, 4], [5, 9], [10, 14]]);
    expect(w.bars[1]).toEqual({ time: MON + WEEK, open: 15, high: 20, low: 14, close: 19, volume: 500 });
    expect(weekStartOf(MON + 3 * DAY + 3600)).toBe(MON);
    expect(weekStartOf(MON - 1)).toBe(MON - WEEK);
  });

  it("WCL di 1D (dari agregasi) dan di 1W memberi minggu yang sama", () => {
    const d = wclDaily();
    const fromDaily = analyzeFullCycleMap(d, "1D", "US")!.wcl!;
    const weekly = aggregateWeekly(d).bars;
    const fromWeekly = analyzeFullCycleMap(weekly, "1W", "US")!.wcl!;
    expect(fromDaily.marks.length).toBeGreaterThan(8);
    expect(fromDaily.marks.map((x) => x.time)).toEqual(fromWeekly.marks.map((x) => x.time));
    for (const [i, mk] of fromDaily.marks.entries()) {
      if (i > 0) expect(mk.weeksFromPrev!).toBeGreaterThanOrEqual(WCL_MIN_SPACING);
      // dipetakan ke rentang bar harian minggu itu
      expect(d[mk.startIndex].time).toBeGreaterThanOrEqual(mk.startTime);
      expect(d[mk.endIndex].time).toBeLessThan(mk.endTime);
      expect(Math.min(...d.slice(mk.startIndex, mk.endIndex + 1).map((b) => b.low))).toBe(mk.price);
    }
    const wm = fromWeekly.marks.at(-1)!;
    expect(fromWeekly.marks.every((x) => x.startIndex === x.endIndex)).toBe(true);
    expect(weekly[wm.startIndex].time).toBe(wm.time);
  });

  it("proyeksi pita WCL: minggu ke-28 s.d. ke-34 sejak WCL terakhir", () => {
    const w = analyzeFullCycleMap(wclDaily(), "1D", "US")!.wcl!;
    const lastW = w.marks.at(-1)!;
    expect(w.projection.startTime).toBe(lastW.time + 28 * WEEK);
    expect(w.projection.endTime).toBe(lastW.time + 35 * WEEK);
    expect(w.projection.extendedFrom).toBe(lastW.time + 33 * WEEK);
    expect([w.windowMin, w.windowMax, w.extendedMax]).toEqual([28, 32, 34]);
    expect(formatWclPill(w)).toBe(`WCL · Mgg ${w.weeksSinceLow}/28–34`);
    expect(wclPillTitle(w)).toContain("DSS mingguan");
  });
});

describe("4-Year Cycle", () => {
  const lowsCrypto = [...CRYPTO_4YCL_ANCHORS.map((d) => ({ time: utc(d) })), { time: utc("2022-11-21") + 1460 * DAY }, { time: utc("2022-11-21") + 2920 * DAY }];

  it("segmen bull ~3 tahun (1.095 hari) lalu bear sampai 4YCL berikutnya", () => {
    const segs = fourYearSegments(lowsCrypto);
    expect(segs[0]).toEqual({ kind: "BULL_3Y", startTime: utc("2015-01-14"), endTime: utc("2015-01-14") + 1095 * DAY });
    expect(segs[1]).toEqual({ kind: "BEAR_1Y", startTime: utc("2015-01-14") + 1095 * DAY, endTime: utc("2018-12-15") });
    const last = segs.slice(-4, -2);
    expect(last.map((s) => s.kind)).toEqual(["BULL_3Y", "BEAR_1Y"]);
    expect(last[1].endTime - last[1].startTime).toBe(365 * DAY);
  });

  it("crypto: fase Bull, Bear, dan Zona Bottom dengan hitung mundur hari", () => {
    const bull = fourYearStatusAt(lowsCrypto, utc("2024-06-01"))!;
    expect(bull).toMatchObject({ phase: "BULL_3Y", nextTransition: "BEAR_1Y" });
    expect(bull.daysToTransition).toBe(Math.round((utc("2022-11-21") + 1095 * DAY - utc("2024-06-01")) / DAY));
    const bear = fourYearStatusAt(lowsCrypto, utc("2026-03-01"))!;
    expect(bear).toMatchObject({ phase: "BEAR_1Y", nextTransition: "4YCL" });
    expect(bear.daysTo4Ycl).toBe(Math.round((utc("2022-11-21") + 1460 * DAY - utc("2026-03-01")) / DAY));
    const bottom = fourYearStatusAt(lowsCrypto, utc("2026-10-01"))!;
    expect(bottom.phase).toBe("BOTTOM_ZONE_4YCL");
    expect(bottom.basePhase).toBe("BEAR_1Y");
    expect(bottom.daysTo4Ycl).toBeGreaterThan(0);
  });

  it("crypto lewat analyzeFullCycleMap: jangkar Bitcoin + proyeksi ~1.460 hari, konfluensi WCL", () => {
    const btc = daily(1500, (i) => 30_000 + 50 * i + 8_000 * Math.sin((2 * Math.PI * i) / 210), false, utc("2022-11-01"));
    const m = analyzeFullCycleMap(btc, "1D", "CRYPTO")!;
    const f = m.fourYear!;
    expect(f.method).toBe("CRYPTO_ANCHOR");
    expect(f.lows.slice(0, 3)).toEqual(CRYPTO_4YCL_ANCHORS.map((d) => ({ time: utc(d), projected: false })));
    expect(f.lows[3]).toEqual({ time: utc("2022-11-21") + 1460 * DAY, projected: true });
    for (const w of m.wcl!.marks) expect(w.is4YclConfluence).toBe(f.lows.some((l) => Math.abs(l.time - w.time) <= 16 * WEEK));
    expect(m.wcl!.marks.some((w) => w.is4YclConfluence)).toBe(true); // WCL awal dekat 4YCL Nov 2022
    expect(formatFourYearPill(f)).toMatch(/^4Y · (Bull|Bear) · Sisa ~\d+h$|^4Y · Zona Bottom$/);
    expect(fourYearPillTitle(f)).toContain("Jangkar siklus 4 tahun Bitcoin");
    expect(fourYearPillTitle(f)).toContain("bukan sinyal pasti");
  });

  it("non-crypto: major low terdeteksi (jendela 180–220 minggu) dengan label estimasi", () => {
    const m = analyzeFullCycleMap(wclDaily(), "1D", "IDX")!;
    const f = m.fourYear!;
    expect(f.method).toBe("DETECTED_LOW");
    const confirmed = f.lows.filter((l) => !l.projected);
    expect(confirmed.length).toBeGreaterThanOrEqual(2);
    const gapWeeks = (confirmed[1].time - confirmed[0].time) / WEEK;
    expect(gapWeeks).toBeGreaterThanOrEqual(180);
    expect(gapWeeks).toBeLessThanOrEqual(220);
    expect(f.lows.at(-1)!.projected).toBe(true);
    expect(fourYearPillTitle(f)).toContain("estimasi");
    const s = f.status;
    expect(s.daysInPhase).toBeGreaterThanOrEqual(0);
    expect(s.daysToTransition).toBeGreaterThanOrEqual(0);
  });

  it("pill 4Y: Bull/Bear menampilkan sisa hari", () => {
    const bear = { method: "CRYPTO_ANCHOR" as const, lows: [], segments: [], status: fourYearStatusAt(lowsCrypto, utc("2026-03-01"))! };
    expect(formatFourYearPill(bear)).toBe(`4Y · Bear · Sisa ~${bear.status.daysToTransition}h`);
    const zone = { ...bear, status: fourYearStatusAt(lowsCrypto, utc("2026-12-23"))! };
    expect(formatFourYearPill(zone)).toBe("4Y · Zona Bottom");
    expect(fourYearStatusAt(lowsCrypto.slice(0, 2), utc("2026-12-23"))).toBeNull(); // di luar segmen
  });
});

describe("anti look-ahead (Bar Replay)", () => {
  it("analisis bars[0..k] tidak bergantung pada bar sesudah k dan tidak menandai DCL sebelum 3 bar konfirmasi", () => {
    const bars = dclSeries(400);
    for (const k of [150, 220, 300, 397]) {
      const visible = bars.slice(0, k + 1);
      const a = analyzeFullCycleMap(visible, "1D", "CRYPTO")!;
      const crashed = visible.concat(bars.slice(k + 1).map((b) => ({ ...b, low: 1, close: 2, high: 3, open: 2 })));
      expect(analyzeFullCycleMap(crashed.slice(0, k + 1), "1D", "CRYPTO")).toEqual(a);
      expect(a.asOf).toBe(bars[k].time);
      for (const mk of a.dcl!.marks) expect(mk.index).toBeLessThanOrEqual(k - PIVOT_RIGHT);
    }
    // DCL di bar 394 belum terlihat bila hanya 2 bar sesudahnya yang tampil
    expect(analyzeFullCycleMap(bars.slice(0, 397), "1D", "US")!.dcl!.marks.at(-1)!.index).toBe(349);
    expect(analyzeFullCycleMap(bars.slice(0, 398), "1D", "US")!.dcl!.marks.at(-1)!.index).toBe(394);
  });
});

describe("timeToLogical & estimateBarsPerDay", () => {
  const bars = daily(10, (i) => i, true); // 2 minggu hari kerja
  it("di dalam data: indeks (diinterpolasi), di luar: ekstrapolasi", () => {
    expect(timeToLogical(bars, bars[3].time, 1)).toBe(3);
    expect(timeToLogical(bars, bars[3].time + DAY / 2, 1)).toBeCloseTo(3.5, 9);
    expect(timeToLogical(bars, bars[9].time + 7 * DAY, 5 / 7)).toBeCloseTo(9 + 5, 9);
    expect(timeToLogical(bars, bars[0].time - 2 * DAY, 1)).toBe(-2);
    expect(timeToLogical([], 123, 1)).toBe(0);
  });
  it("bar per hari: saham ~5/7, crypto 1", () => {
    expect(estimateBarsPerDay(daily(200, () => 1, true))).toBeCloseTo(5 / 7, 1);
    expect(estimateBarsPerDay(daily(200, () => 1))).toBe(1);
  });
});
