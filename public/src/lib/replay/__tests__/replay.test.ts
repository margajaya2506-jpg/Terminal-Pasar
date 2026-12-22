import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { computeStats } from "@/lib/backtest/engine";
import {
  REPLAY_SPEEDS,
  buyAtBar,
  createReplayState,
  defaultReplayConfig,
  defaultReplayStart,
  orderQty,
  replaySummary,
  sellAtBar,
  stepBar,
  type ReplayConfig,
} from "../engine";

const DAY = 86_400;
const T0 = 1_790_000_000;
const bar = (i: number, o: number, h: number, l: number, c: number): OhlcBar => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c, volume: 1000 });
const idx = (capital = 1_000_000): ReplayConfig => ({ ...defaultReplayConfig("IDX"), initialCapital: capital });
const us = (capital = 10_000): ReplayConfig => ({ ...defaultReplayConfig("US"), initialCapital: capital });

describe("defaultReplayConfig", () => {
  it("sama dengan backtester: IDX fee 0,15%/0,25% lot 100; US & crypto 0,1%/0,1%", () => {
    expect(defaultReplayConfig("IDX")).toEqual({ initialCapital: 100_000_000, buyFeePct: 0.15, sellFeePct: 0.25, lotSize: 100 });
    expect(defaultReplayConfig("US")).toEqual({ initialCapital: 10_000, buyFeePct: 0.1, sellFeePct: 0.1, lotSize: 1 });
    expect(defaultReplayConfig("CRYPTO")).toMatchObject({ buyFeePct: 0.1, sellFeePct: 0.1, lotSize: 0.0001 });
  });
});

describe("buyAtBar", () => {
  it("IDX: qty dibulatkan ke kelipatan 100 lembar, fee beli 0,15% dipotong dari kas", () => {
    const cfg = idx(1_000_000);
    const b = bar(0, 1_000, 1_010, 990, 1_000);
    const r = buyAtBar(createReplayState(cfg, b, 0), b, cfg, { pct: 100 });
    expect(r.error).toBeNull();
    // 1.000.000 / (1.000 × 1,0015) = 998,5 → 900 lembar (9 lot)
    expect(r.state.position).toMatchObject({ qty: 900, avgPrice: 1_000, entryTime: b.time, entryIndex: 0 });
    expect(r.state.position!.buyFee).toBeCloseTo(1_350, 6);
    expect(r.state.cash).toBeCloseTo(1_000_000 - 900_000 - 1_350, 6);
    expect(r.state.position!.qty % 100).toBe(0);
  });

  it("alokasi 25% / 50% dan SL/TP persen dari harga entry", () => {
    const cfg = idx(1_000_000);
    const b = bar(0, 1_000, 1_000, 1_000, 1_000);
    expect(orderQty(1_000_000, 1_000, cfg, { pct: 25 })).toBe(200);
    expect(orderQty(1_000_000, 1_000, cfg, { pct: 50 })).toBe(400);
    expect(orderQty(1_000_000, 1_000, cfg, { qty: 350 })).toBe(300);
    const r = buyAtBar(createReplayState(cfg, b, 0), b, cfg, { pct: 50 }, 5, 10);
    expect(r.state.position).toMatchObject({ qty: 400, sl: 950, tp: 1_100 });
  });

  it("saldo kurang dari 1 lot → error, state tidak berubah; posisi terbuka → tidak bisa beli lagi", () => {
    const cfg = idx(50_000);
    const b = bar(0, 1_000, 1_000, 1_000, 1_000);
    const s0 = createReplayState(cfg, b, 0);
    const r = buyAtBar(s0, b, cfg, { pct: 100 });
    expect(r.error).toMatch(/1 lot/);
    expect(r.state).toBe(s0);
    const big = idx(1_000_000);
    const open = buyAtBar(createReplayState(big, b, 0), b, big, { pct: 25 }).state;
    expect(buyAtBar(open, b, big, { pct: 25 }).error).toMatch(/terbuka/);
  });
});

describe("sellAtBar", () => {
  it("fee jual 0,25% IDX, Net PnL & Return % konsisten dengan backtester", () => {
    const cfg = idx(1_000_000);
    const b0 = bar(0, 1_000, 1_000, 1_000, 1_000);
    const b1 = bar(1, 1_100, 1_100, 1_100, 1_100);
    let s = buyAtBar(createReplayState(cfg, b0, 0), b0, cfg, { pct: 100 }).state;
    s = stepBar(s, b1, cfg);
    s = sellAtBar(s, b1, cfg, "MANUAL");
    const t = s.trades[0];
    const buyFee = 900 * 1_000 * 0.0015;
    const sellFee = 900 * 1_100 * 0.0025;
    expect(t).toMatchObject({ qty: 900, entryPrice: 1_000, exitPrice: 1_100, exitReason: "MANUAL", entryIndex: 0, exitIndex: 1, barsHeld: 2 });
    expect(t.grossPnl).toBeCloseTo(90_000, 6);
    expect(t.fees).toBeCloseTo(buyFee + sellFee, 6);
    expect(t.netPnl).toBeCloseTo(90_000 - buyFee - sellFee, 6);
    expect(t.returnPct).toBeCloseTo(((90_000 - buyFee - sellFee) / (900_000 + buyFee)) * 100, 6);
    expect(s.position).toBeNull();
    expect(s.cash).toBeCloseTo(1_000_000 + t.netPnl, 6);
  });

  it("US: fee beli & jual 0,1%, qty utuh", () => {
    const cfg = us(10_000);
    const b0 = bar(0, 100, 100, 100, 100);
    const b1 = bar(1, 95, 95, 95, 95);
    let s = buyAtBar(createReplayState(cfg, b0, 0), b0, cfg, { pct: 100 }).state;
    expect(s.position!.qty).toBe(99); // 10.000 / 100,1 = 99,9
    s = sellAtBar(stepBar(s, b1, cfg), b1, cfg);
    expect(s.trades[0].fees).toBeCloseTo(99 * 100 * 0.001 + 99 * 95 * 0.001, 8);
    expect(s.trades[0].netPnl).toBeLessThan(0);
  });

  it("tanpa posisi → state sama", () => {
    const cfg = us();
    const b = bar(0, 1, 1, 1, 1);
    const s = createReplayState(cfg, b, 0);
    expect(sellAtBar(s, b, cfg)).toBe(s);
  });
});

describe("stepBar: SL/TP otomatis", () => {
  const cfg = idx(1_000_000);
  const b0 = bar(0, 1_000, 1_000, 1_000, 1_000);
  const opened = () => buyAtBar(createReplayState(cfg, b0, 0), b0, cfg, { pct: 100 }, 5, 10).state; // SL 950, TP 1.100

  it("TP tersentuh intrabar → keluar di level TP", () => {
    const s = stepBar(opened(), bar(1, 1_020, 1_120, 1_000, 1_050), cfg);
    expect(s.trades[0]).toMatchObject({ exitReason: "TP", exitPrice: 1_100, exitIndex: 1 });
    expect(s.index).toBe(1);
  });

  it("SL tersentuh intrabar → keluar di level SL", () => {
    const s = stepBar(opened(), bar(1, 990, 1_000, 940, 960), cfg);
    expect(s.trades[0]).toMatchObject({ exitReason: "SL", exitPrice: 950 });
  });

  it("SL & TP di candle yang sama → SL (konservatif)", () => {
    const s = stepBar(opened(), bar(1, 1_000, 1_150, 900, 1_000), cfg);
    expect(s.trades[0]).toMatchObject({ exitReason: "SL", exitPrice: 950 });
    expect(s.trades[0].netPnl).toBeLessThan(0);
  });

  it("gap melewati level → keluar di open", () => {
    expect(stepBar(opened(), bar(1, 900, 910, 880, 905), cfg).trades[0]).toMatchObject({ exitReason: "SL", exitPrice: 900 });
    expect(stepBar(opened(), bar(1, 1_200, 1_210, 1_190, 1_205), cfg).trades[0]).toMatchObject({ exitReason: "TP", exitPrice: 1_200 });
  });

  it("tidak tersentuh → posisi tetap, ekuitas mark-to-market", () => {
    const s = stepBar(opened(), bar(1, 1_000, 1_040, 980, 1_020), cfg);
    expect(s.position).not.toBeNull();
    expect(s.trades).toHaveLength(0);
    const sum = replaySummary(s);
    expect(sum.unrealizedPnl).toBeCloseTo(900 * 1_020 - (900_000 + 1_350), 6);
    expect(sum.equity).toBeCloseTo(s.cash + 900 * 1_020, 6);
    expect(sum.equity - 1_000_000).toBeCloseTo(sum.realizedPnl + sum.unrealizedPnl, 6);
  });
});

describe("replaySummary: rekap Win/Loss", () => {
  it("menghitung win, loss, win rate, realized PnL, dan net profit % lewat computeStats", () => {
    const cfg = us(10_000);
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 110, 110, 110, 110), bar(2, 100, 100, 100, 100), bar(3, 90, 90, 90, 90), bar(4, 100, 100, 100, 100), bar(5, 120, 120, 120, 120)];
    let s = createReplayState(cfg, bars[0], 0);
    s = buyAtBar(s, bars[0], cfg, { pct: 100 }).state;
    s = stepBar(s, bars[1], cfg);
    s = sellAtBar(s, bars[1], cfg); // menang
    s = stepBar(s, bars[2], cfg);
    s = buyAtBar(s, bars[2], cfg, { pct: 100 }).state;
    s = stepBar(s, bars[3], cfg);
    s = sellAtBar(s, bars[3], cfg); // kalah
    s = stepBar(s, bars[4], cfg);
    s = buyAtBar(s, bars[4], cfg, { pct: 50 }).state;
    s = stepBar(s, bars[5], cfg);
    s = sellAtBar(s, bars[5], cfg); // menang
    const sum = replaySummary(s);
    expect(sum).toMatchObject({ wins: 2, losses: 1, winRatePct: 66.67 });
    expect(sum.realizedPnl).toBeCloseTo(s.trades.reduce((a, t) => a + t.netPnl, 0), 8);
    expect(sum.unrealizedPnl).toBe(0);
    expect(sum.netProfitPct).toBeCloseTo(((s.cash - 10_000) / 10_000) * 100, 2);
    expect(sum.stats).toEqual(computeStats(s.trades, s.equityCurve, 10_000));
    expect(s.trades.map((t) => t.id)).toEqual([1, 2, 3]);
  });
});

describe("helper replay", () => {
  it("kecepatan 1x/2x/5x = 700/350/140 ms dan titik mulai default 50%", () => {
    expect(REPLAY_SPEEDS).toEqual({ "1x": 700, "2x": 350, "5x": 140 });
    expect(defaultReplayStart(200)).toBe(100);
    expect(defaultReplayStart(3)).toBe(1);
    expect(defaultReplayStart(2)).toBe(1);
  });
});
