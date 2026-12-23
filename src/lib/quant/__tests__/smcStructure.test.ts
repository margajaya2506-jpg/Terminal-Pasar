import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import {
  analyzeSmcStructure,
  computeDealingRange,
  FVG_MIN_ATR,
  formatSmcPill,
  MAX_ACTIVE_FVG_PER_SIDE,
  MAX_ACTIVE_OB_PER_SIDE,
  MAX_STRUCTURE_EVENTS,
  OB_DISPLACEMENT_ATR,
  PIVOT_LEFT,
  PIVOT_RIGHT,
  scanSmcStructure,
  SMC_DISCLAIMER,
  smcPillTitle,
  type SmcAnalysis,
} from "../smcStructure";

const DAY = 86_400;
const T0 = Date.UTC(2025, 0, 1) / 1000;
type Ohlc = [open: number, high: number, low: number, close: number];
const mk = (rows: Ohlc[]): OhlcBar[] => rows.map(([open, high, low, close], i) => ({ time: T0 + i * DAY, open, high, low, close, volume: 1 }));
/** n bar datar (range 1) agar ATR(14) ≈ 1 dan tidak ada pivot. */
const flat = (n: number, c = 100): Ohlc[] => Array.from({ length: n }, () => [c, c + 0.5, c - 0.5, c]);

/**
 * Skenario struktur: swing high 103 (bar 16), wick menembus tanpa close (bar 20), BOS bullish (bar 21),
 * swing low 98,5 (bar 24), wick tanpa close (bar 28), CHoCH bearish (bar 29), lalu CHoCH bullish ber-displacement (bar 30).
 */
const STRUCT: Ohlc[] = [
  ...flat(15),
  [100, 101.5, 99.8, 101], // 15
  [101, 103, 100.8, 102], // 16 swing high 103
  [102, 102, 100.5, 101], // 17
  [101, 101.2, 99.6, 100], // 18
  [100, 100.2, 99, 99.5], // 19 → pivot 16 terkonfirmasi
  [99.5, 103.6, 99.3, 102.5], // 20 wick > 103, close < 103
  [102.5, 104.5, 102.2, 104], // 21 close > 103 → BOS bullish
  [104, 104.8, 103, 103.5], // 22 swing high 104,8
  [103.5, 103.8, 101.5, 102], // 23
  [102, 102.3, 98.5, 99.5], // 24 swing low 98,5
  [99.5, 101, 99, 100.5], // 25
  [100.5, 101.5, 99.8, 101], // 26
  [101, 101.8, 100, 100.8], // 27 → pivot 24 terkonfirmasi
  [100.8, 100.9, 98, 98.8], // 28 wick < 98,5, close > 98,5
  [98.8, 99, 97, 97.5], // 29 close < 98,5 → CHoCH bearish
  [97.5, 106, 97.4, 105.5], // 30 close > 104,8 → CHoCH bullish, displacement → OB+ dari bar 29
];

describe("smcStructure — konstanta", () => {
  it("nilai baku sesuai spesifikasi", () => {
    expect([PIVOT_LEFT, PIVOT_RIGHT, FVG_MIN_ATR, OB_DISPLACEMENT_ATR, MAX_STRUCTURE_EVENTS, MAX_ACTIVE_FVG_PER_SIDE, MAX_ACTIVE_OB_PER_SIDE]).toEqual([5, 3, 0.25, 1.2, 12, 3, 2]);
    expect(SMC_DISCLAIMER).toBe("Deteksi struktur ICT/SMC deterministik untuk riset objektif, bukan sinyal pasti.");
  });

  it("null bila bar kurang dari 20", () => {
    expect(analyzeSmcStructure(mk(flat(19)))).toBeNull();
    expect(analyzeSmcStructure(mk(flat(20)))).not.toBeNull();
    expect(analyzeSmcStructure(mk(flat(20)))!.trend).toBe("NEUTRAL");
  });
});

describe("smcStructure — BOS vs CHoCH (close candle, bukan wick)", () => {
  const bars = mk(STRUCT);

  it("wick menembus swing high tanpa close di atasnya bukan BOS", () => {
    const upTo20 = scanSmcStructure(bars.slice(0, 21));
    expect(upTo20.structures).toEqual([]);
    expect(upTo20.trend).toBe("NEUTRAL");
  });

  it("close pertama di atas swing high → BOS bullish dari tren NEUTRAL", () => {
    const s = scanSmcStructure(bars.slice(0, 22)).structures;
    expect(s).toEqual([{ kind: "BOS", direction: "BULLISH", pivotIndex: 16, pivotTime: bars[16].time, breakIndex: 21, breakTime: bars[21].time, price: 103 }]);
  });

  it("wick di bawah swing low bukan break; close di bawahnya saat tren bullish → CHoCH bearish", () => {
    expect(scanSmcStructure(bars.slice(0, 29)).structures).toHaveLength(1);
    const s = scanSmcStructure(bars.slice(0, 30));
    expect(s.structures[1]).toMatchObject({ kind: "CHoCH", direction: "BEARISH", pivotIndex: 24, breakIndex: 29, price: 98.5 });
    expect(s.trend).toBe("BEARISH");
  });

  it("break swing high saat tren bearish → CHoCH bullish; pivot hanya dipakai sesudah terkonfirmasi (p + 3)", () => {
    const s = scanSmcStructure(bars);
    expect(s.structures.map((e) => `${e.kind}:${e.direction}:${e.pivotIndex}->${e.breakIndex}`)).toEqual(["BOS:BULLISH:16->21", "CHoCH:BEARISH:24->29", "CHoCH:BULLISH:22->30"]);
    expect(s.trend).toBe("BULLISH");
    for (const e of s.structures) expect(e.breakIndex).toBeGreaterThanOrEqual(e.pivotIndex + PIVOT_RIGHT);
  });

  it("struktur dibatasi 12 event terakhir", () => {
    // Zig-zag panjang: banyak pivot dan break bergantian.
    const rows: Ohlc[] = [...flat(15)];
    for (let i = 0; i < 400; i++) {
      const c = 100 + 8 * Math.sin(i / 4) + 3 * Math.sin(i / 1.7);
      const o = rows[rows.length - 1][3];
      rows.push([o, Math.max(o, c) + 0.4, Math.min(o, c) - 0.4, c]);
    }
    const all = scanSmcStructure(mk(rows)).structures;
    const a = analyzeSmcStructure(mk(rows))!;
    expect(all.length).toBeGreaterThan(MAX_STRUCTURE_EVENTS);
    expect(a.structures).toEqual(all.slice(-MAX_STRUCTURE_EVENTS));
  });
});

describe("smcStructure — Fair Value Gap", () => {
  const bull = mk([
    ...flat(20),
    [100, 101, 99.8, 100.8], // 20 high 101
    [100.8, 104, 100.6, 103.8], // 21 candle impuls
    [103.8, 104.5, 102, 104], // 22 low 102 > 101 → Bullish FVG [101, 102], CE 101,5
    [104, 104.6, 101.8, 104.2], // 23 low 101,8 > CE → masih aktif
    [104.2, 104.4, 101.5, 103], // 24 low 101,5 ≤ CE → mitigated
  ]);

  it("Bullish FVG: bottom = high bar i − 2, top = low bar i, CE 50%", () => {
    const fvgs = scanSmcStructure(bull.slice(0, 24)).fvgs;
    expect(fvgs).toEqual([{ direction: "BULLISH", startIndex: 22, startTime: bull[22].time, bottom: 101, top: 102, ce: 101.5, mitigated: false, mitigatedIndex: null }]);
    expect(analyzeSmcStructure(bull.slice(0, 24))!.activeFvgs).toHaveLength(1);
  });

  it("mitigasi tepat saat low menyentuh CE (50%), lalu keluar dari activeFvgs", () => {
    const fvg = scanSmcStructure(bull).fvgs[0];
    expect(fvg.mitigated).toBe(true);
    expect(fvg.mitigatedIndex).toBe(24);
    expect(analyzeSmcStructure(bull)!.activeFvgs).toEqual([]);
  });

  it("Bearish FVG (cerminan) dan mitigasi saat high ≥ CE", () => {
    const bear = mk([
      ...flat(20),
      [100, 100.2, 99, 99.2], // 20 low 99
      [99.2, 99.4, 96, 96.2], // 21
      [96.2, 98, 95.5, 96], // 22 high 98 < 99 → Bearish FVG [98, 99], CE 98,5
      [96, 98.4, 95.8, 96.1], // 23 high 98,4 < CE → aktif
      [96.1, 98.5, 95.9, 97], // 24 high 98,5 ≥ CE → mitigated
    ]);
    const z = scanSmcStructure(bear.slice(0, 24)).fvgs;
    expect(z).toEqual([{ direction: "BEARISH", startIndex: 22, startTime: bear[22].time, bottom: 98, top: 99, ce: 98.5, mitigated: false, mitigatedIndex: null }]);
    expect(scanSmcStructure(bear).fvgs[0]).toMatchObject({ mitigated: true, mitigatedIndex: 24 });
  });

  it("celah lebih kecil dari 0,25 × ATR(14) diabaikan (noise mikro)", () => {
    const tiny = mk([...flat(20), [100, 100.5, 99.9, 100.4], [100.4, 100.9, 100.3, 100.8], [100.8, 101.2, 100.6, 101]]);
    // celah bar 22: low 100,6 − high bar 20 100,5 = 0,1 < 0,25 × ATR ≈ 0,25
    expect(scanSmcStructure(tiny).fvgs).toEqual([]);
  });

  it("activeFvgs maksimal 3 terbaru per arah", () => {
    const rows: Ohlc[] = [...flat(20)];
    let c = 100;
    for (let k = 0; k < 6; k++) {
      // tangga naik: tiap 3 bar membentuk Bullish FVG yang tidak pernah dimitigasi
      rows.push([c, c + 0.5, c - 0.2, c + 0.4], [c + 0.4, c + 3, c + 0.3, c + 2.9], [c + 2.9, c + 3.6, c + 1.6, c + 3.4]);
      c += 3.4;
    }
    const all = scanSmcStructure(mk(rows)).fvgs.filter((z) => z.direction === "BULLISH" && !z.mitigated);
    expect(all.length).toBeGreaterThan(MAX_ACTIVE_FVG_PER_SIDE);
    const active = analyzeSmcStructure(mk(rows))!.activeFvgs;
    expect(active).toHaveLength(MAX_ACTIVE_FVG_PER_SIDE);
    expect(active.map((z) => z.startIndex)).toEqual(all.slice(-MAX_ACTIVE_FVG_PER_SIDE).map((z) => z.startIndex));
  });
});

describe("smcStructure — Order Block", () => {
  it("BOS/CHoCH dengan displacement ≥ 1,2 × ATR → OB dari candle berlawanan terakhir (maks 8 bar mundur)", () => {
    const s = scanSmcStructure(mk(STRUCT));
    const bullOb = s.orderBlocks.filter((o) => o.direction === "BULLISH");
    expect(bullOb).toEqual([{ direction: "BULLISH", startIndex: 29, startTime: T0 + 29 * DAY, bottom: 97, top: 99, mitigated: false, invalidated: false }]);
    // BOS bar 21 (body 1,5 < 1,2 × ATR) tidak membuat OB
    expect(s.orderBlocks.some((o) => o.startIndex < 21)).toBe(false);
    expect(analyzeSmcStructure(mk(STRUCT))!.activeObs.map((o) => o.startIndex)).toContain(29);
  });

  it("Bullish OB mitigated saat low ≤ top (tanpa invalidasi)", () => {
    const bars = mk([...STRUCT, [105.5, 106.5, 104, 106], [106, 106.2, 98.5, 100]]);
    const ob = scanSmcStructure(bars).orderBlocks.find((o) => o.startIndex === 29)!;
    expect(ob).toMatchObject({ mitigated: true, invalidated: false });
    expect(scanSmcStructure(bars.slice(0, 32)).orderBlocks.find((o) => o.startIndex === 29)).toMatchObject({ mitigated: false, invalidated: false });
    expect(analyzeSmcStructure(bars)!.activeObs.some((o) => o.startIndex === 29)).toBe(false);
  });

  it("Bullish OB invalidated saat close < bottom", () => {
    const bars = mk([...STRUCT, [105.5, 106.5, 104, 106], [106, 106, 96, 96.5]]);
    const ob = scanSmcStructure(bars).orderBlocks.find((o) => o.startIndex === 29)!;
    expect(ob.invalidated).toBe(true);
    expect(analyzeSmcStructure(bars)!.activeObs.some((o) => o.startIndex === 29)).toBe(false);
  });

  it("Bearish OB (cerminan): invalidated saat close > top", () => {
    // Swing low lalu breakdown ber-displacement (body besar) setelah candle bullish.
    const rows: Ohlc[] = [
      ...flat(15),
      [100, 100.2, 98.5, 99], // 15
      [99, 99.2, 97, 98], // 16 swing low 97
      [98, 99.5, 97.8, 99], // 17
      [99, 100, 98.6, 99.8], // 18
      [99.8, 100.4, 99.2, 100], // 19 → pivot 16 terkonfirmasi
      [100, 101, 99.7, 100.8], // 20 candle bullish (calon OB−)
      [100.8, 100.9, 93, 93.5], // 21 close < 97, body 7,3 → BOS bearish + OB− [99,7; 101]
      [93.5, 95, 93, 94.5], // 22
    ];
    const s = scanSmcStructure(mk(rows));
    expect(s.structures[0]).toMatchObject({ kind: "BOS", direction: "BEARISH", breakIndex: 21 });
    expect(s.orderBlocks).toEqual([{ direction: "BEARISH", startIndex: 20, startTime: T0 + 20 * DAY, bottom: 99.7, top: 101, mitigated: false, invalidated: false }]);
    const after = scanSmcStructure(mk([...rows, [94.5, 102, 94.4, 101.5]])).orderBlocks[0];
    expect(after).toMatchObject({ invalidated: true, mitigated: true });
  });
});

describe("smcStructure — Dealing Range (Premium / Discount / OTE)", () => {
  const range = (lastClose: number) => {
    const rows: Ohlc[] = Array.from({ length: 45 }, (_, i) => (i === 10 ? [100, 120, 99, 100] : i === 20 ? [100, 101, 80, 100] : [100, 100.5, 99.5, 100]));
    rows[44] = [100, Math.max(100, lastClose) + 0.1, Math.min(100, lastClose) - 0.1, lastClose];
    return mk(rows);
  };

  it("high/low 40 bar terakhir, equilibrium 50%, posisi %, zona Discount", () => {
    const dr = computeDealingRange(range(90), "BULLISH")!;
    expect(dr.high).toBe(120);
    expect(dr.low).toBe(80);
    expect(dr.equilibrium).toBe(100);
    expect(dr.positionPct).toBeCloseTo(25, 10);
    expect(dr.zone).toBe("DISCOUNT");
  });

  it("zona Premium dan Equilibrium", () => {
    expect(computeDealingRange(range(110), "NEUTRAL")!.zone).toBe("PREMIUM");
    expect(computeDealingRange(range(100), "NEUTRAL")!.zone).toBe("EQUILIBRIUM");
    expect(computeDealingRange(range(100), "NEUTRAL")!.positionPct).toBeCloseTo(50, 10);
  });

  it("bar < 40: seluruh bar; range 0 → posisi 50%", () => {
    const dr = computeDealingRange(mk(Array.from({ length: 25 }, () => [100, 100, 100, 100] as Ohlc)), "NEUTRAL")!;
    expect(dr.positionPct).toBe(50);
    expect(dr.zone).toBe("EQUILIBRIUM");
  });

  it("OTE mengikuti tren: Bullish/Neutral di Discount 21–38,2%, Bearish di Premium 61,8–79%", () => {
    const bull = computeDealingRange(range(90), "BULLISH")!;
    expect([bull.oteBottom, bull.oteTop, bull.oteSweetSpot]).toEqual([80 + 0.21 * 40, 80 + 0.382 * 40, 80 + 0.295 * 40]);
    const neutral = computeDealingRange(range(90), "NEUTRAL")!;
    expect(neutral.oteBottom).toBe(bull.oteBottom);
    const bear = computeDealingRange(range(90), "BEARISH")!;
    expect([bear.oteBottom, bear.oteTop, bear.oteSweetSpot]).toEqual([80 + 0.618 * 40, 80 + 0.79 * 40, 80 + 0.705 * 40]);
  });

  it("analyzeSmcStructure memakai tren hasil struktur untuk OTE", () => {
    const a = analyzeSmcStructure(mk(STRUCT))!;
    expect(a.dealingRange).toEqual(computeDealingRange(mk(STRUCT), a.trend));
  });
});

describe("smcStructure — nol look-ahead", () => {
  // Random walk deterministik (LCG) dengan candle realistis.
  let seed = 7;
  const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
  const rows: Ohlc[] = [];
  let c = 100;
  for (let i = 0; i < 320; i++) {
    const o = c;
    c = Math.max(5, c + (rnd() - 0.5) * 4 + (rnd() < 0.05 ? (rnd() - 0.5) * 14 : 0));
    rows.push([o, Math.max(o, c) + rnd() * 1.5, Math.min(o, c) - rnd() * 1.5, c]);
  }
  const bars = mk(rows);
  const full = scanSmcStructure(bars);

  it("data acak menghasilkan semua jenis temuan", () => {
    expect(full.structures.some((e) => e.kind === "BOS")).toBe(true);
    expect(full.structures.some((e) => e.kind === "CHoCH")).toBe(true);
    expect(full.fvgs.length).toBeGreaterThan(5);
    expect(full.orderBlocks.length).toBeGreaterThan(2);
  });

  it("hasil di bar k identik bila bar sesudah k dipotong", () => {
    for (const k of [25, 60, 111, 180, 247, 300]) {
      const cut = scanSmcStructure(bars.slice(0, k + 1));
      expect(cut.structures).toEqual(full.structures.filter((e) => e.breakIndex <= k));
      expect(cut.fvgs).toEqual(
        full.fvgs
          .filter((z) => z.startIndex <= k)
          .map((z) => (z.mitigatedIndex !== null && z.mitigatedIndex <= k ? z : { ...z, mitigated: false, mitigatedIndex: null })),
      );
      expect(cut.orderBlocks.map(({ direction, startIndex, bottom, top }) => ({ direction, startIndex, bottom, top }))).toEqual(
        full.orderBlocks.slice(0, cut.orderBlocks.length).map(({ direction, startIndex, bottom, top }) => ({ direction, startIndex, bottom, top })),
      );
      // tren per bar k = arah break terakhir sampai bar k
      const last = full.structures.filter((e) => e.breakIndex <= k).pop();
      expect(cut.trend).toBe(last ? last.direction : "NEUTRAL");
      // analisis bar k bergantung hanya pada bar 0..k
      expect(analyzeSmcStructure(bars.slice(0, k + 1))).toEqual(analyzeSmcStructure(mk(rows.slice(0, k + 1))));
    }
  });
});

describe("smcStructure — pill HUD", () => {
  const base: SmcAnalysis = { trend: "BULLISH", structures: [], activeFvgs: [], activeObs: [], dealingRange: null };
  const dr = (positionPct: number, zone: "PREMIUM" | "DISCOUNT" | "EQUILIBRIUM") => ({ high: 1, low: 0, equilibrium: 0.5, positionPct, zone, oteBottom: 0, oteTop: 0, oteSweetSpot: 0 });

  it("format: SMC · tren · zona (posisi %)", () => {
    expect(formatSmcPill({ ...base, dealingRange: dr(34.4, "DISCOUNT") })).toBe("SMC · Bullish · Discount (34%)");
    expect(formatSmcPill({ ...base, trend: "BEARISH", dealingRange: dr(71.6, "PREMIUM") })).toBe("SMC · Bearish · Premium (72%)");
    expect(formatSmcPill({ ...base, trend: "NEUTRAL" })).toBe("SMC · Neutral");
  });

  it("tooltip: tren, OB & FVG aktif, posisi %, disclaimer", () => {
    const a = analyzeSmcStructure(mk(STRUCT))!;
    const t = smcPillTitle(a);
    expect(t).toContain("Tren SMC: Bullish (terakhir: CHoCH Bullish)");
    expect(t).toContain(`OB aktif: ${a.activeObs.length}`);
    expect(t).toContain(`FVG aktif: ${a.activeFvgs.length}`);
    expect(t).toContain(`Posisi ${Math.round(a.dealingRange!.positionPct)}% di dealing range 40 bar`);
    expect(t.endsWith(SMC_DISCLAIMER)).toBe(true);
  });
});
