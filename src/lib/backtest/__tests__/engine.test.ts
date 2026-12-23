import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { atr, ema, rsi } from "@/lib/ta/indicators";
import { PROTECTIVE_STOP_ATR, compareAllStrategies, computeStats, defaultConfig, positionSize, roundDownToLot, runBacktest } from "../engine";
import { STRATEGIES, TB_MAX_BARS, TB_SL_ATR, TB_TP_ATR } from "../strategies";
import type { BacktestConfig, BacktestTrade, EquityPoint, PreparedStrategy } from "../types";

const DAY = 86_400;
const T0 = 1_790_000_000;
const bar = (i: number, o: number, h: number, l: number, c: number): OhlcBar => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c, volume: 1000 });
const flat = (n: number, p: number) => Array.from({ length: n }, (_, i) => bar(i, p, p, p, p));
const fromCloses = (closes: number[], spread = 0.5) =>
  closes.map((c, i) => {
    const o = i > 0 ? closes[i - 1] : c;
    return bar(i, o, Math.max(o, c) + spread, Math.min(o, c) - spread, c);
  });

/** Strategi uji: entry/exit di indeks tertentu. */
const scripted = (entries: number[], exits: number[] = [], extra: Partial<PreparedStrategy> = {}): PreparedStrategy => ({
  warmup: 0,
  entry: (i) => entries.includes(i),
  exit: (i) => exits.includes(i),
  atr: () => null,
  ...extra,
});

const idxCfg = (patch: Partial<BacktestConfig> = {}): BacktestConfig => ({ ...defaultConfig("IDX"), initialCapital: 1_000_000, sizing: "equity", ...patch });

describe("eksekusi tanpa look-ahead, fee, dan lot IDX", () => {
  // bar1 open 1000 (entry), sinyal exit di close bar 2, bar3 open 1100 (exit)
  const bars = [bar(0, 990, 1000, 980, 1000), bar(1, 1000, 1050, 990, 1040), bar(2, 1040, 1100, 1030, 1090), bar(3, 1100, 1120, 1090, 1110), bar(4, 1110, 1120, 1100, 1100)];
  const r = runBacktest(bars, idxCfg(), scripted([0], [2]));
  const t = r.trades[0];

  it("sinyal di close bar i → entry di OPEN bar i+1, exit di OPEN bar berikutnya", () => {
    expect(r.trades).toHaveLength(1);
    expect(t).toMatchObject({ entryIndex: 1, entryPrice: 1000, exitIndex: 3, exitPrice: 1100, exitReason: "SIGNAL", barsHeld: 3 });
  });

  it("lot IDX: dibulatkan ke bawah kelipatan 100 lembar setelah fee beli", () => {
    // 1.000.000 / (1000 × 1,0015) = 998,5 lembar → 900
    expect(t.qty).toBe(900);
    expect(t.qty % 100).toBe(0);
  });

  it("fee beli 0,15% & jual 0,25% dihitung terpisah", () => {
    expect(t.fees).toBeCloseTo(900 * 1000 * 0.0015 + 900 * 1100 * 0.0025, 6); // 1.350 + 2.475
    expect(t.grossPnl).toBe(90_000);
    expect(t.netPnl).toBeCloseTo(90_000 - 3_825, 6);
    expect(t.returnPct).toBeCloseTo((86_175 / (900_000 + 1_350)) * 100, 6);
    expect(r.stats.finalEquity).toBe(1_086_175);
    expect(r.stats.netProfit).toBe(86_175);
    expect(r.stats.netProfitPct).toBeCloseTo(8.62, 2);
  });

  it("kurva ekuitas: kas + posisi di close, satu titik per bar", () => {
    expect(r.equityCurve).toHaveLength(5);
    expect(r.equityCurve[0].equity).toBe(1_000_000);
    // bar1: kas 1.000.000 − 900.000 − 1.350 + 900 × 1040
    expect(r.equityCurve[1].equity).toBeCloseTo(1_000_000 - 901_350 + 936_000, 6);
    expect(r.equityCurve[4].equity).toBeCloseTo(1_086_175, 6);
  });

  it("modal kurang dari 1 lot → tidak ada trade", () => {
    expect(runBacktest(bars, idxCfg({ initialCapital: 50_000 }), scripted([0], [2])).trades).toHaveLength(0);
  });
});

describe("SL / TP / TIME / END", () => {
  it("SL & TP tersentuh di candle yang sama → SL (konservatif)", () => {
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 101, 99, 100), bar(2, 100, 120, 80, 100), bar(3, 100, 100, 100, 100)];
    const r = runBacktest(bars, idxCfg({ lotSize: 1, stopLossPct: 10, takeProfitPct: 10 }), scripted([0]));
    expect(r.trades[0]).toMatchObject({ exitReason: "SL", exitIndex: 2 });
    expect(r.trades[0].exitPrice).toBeCloseTo(90, 9);
  });

  it("gap di bawah SL → keluar di open (lebih buruk dari level SL)", () => {
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 101, 99, 100), bar(2, 80, 82, 78, 81), bar(3, 81, 81, 81, 81)];
    const r = runBacktest(bars, idxCfg({ lotSize: 1, stopLossPct: 5 }), scripted([0]));
    expect(r.trades[0]).toMatchObject({ exitReason: "SL", exitPrice: 80 });
  });

  it("TP tersentuh intrabar → keluar tepat di level TP", () => {
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 101, 99, 100), bar(2, 101, 112, 100, 105), bar(3, 105, 105, 105, 105)];
    const r = runBacktest(bars, idxCfg({ lotSize: 1, takeProfitPct: 10 }), scripted([0]));
    expect(r.trades[0]).toMatchObject({ exitReason: "TP", barsHeld: 2 });
    expect(r.trades[0].exitPrice).toBeCloseTo(110, 9);
  });

  it("batas waktu: keluar di close bar ke-N sejak entry", () => {
    const bars = flat(10, 100);
    const r = runBacktest(bars, idxCfg({ lotSize: 1 }), scripted([0], [], { maxBars: 3 }));
    expect(r.trades[0]).toMatchObject({ entryIndex: 1, exitIndex: 3, exitReason: "TIME", barsHeld: 3 });
  });

  it("posisi terbuka di akhir data ditutup di close terakhir (END)", () => {
    const r = runBacktest(fromCloses([100, 101, 102, 103, 104]), idxCfg({ lotSize: 1 }), scripted([1]));
    expect(r.trades[0]).toMatchObject({ exitReason: "END", exitIndex: 4, exitPrice: 104 });
  });

  it("sinyal di bar terakhir diabaikan (tidak ada bar berikutnya untuk eksekusi)", () => {
    expect(runBacktest(flat(5, 100), idxCfg({ lotSize: 1 }), scripted([4])).trades).toHaveLength(0);
  });
});

describe("ukuran posisi", () => {
  it("mode risk: (ekuitas × 2%) ÷ jarak stop, dibulatkan ke lot 100", () => {
    const cfg = { ...defaultConfig("IDX"), initialCapital: 100_000_000 };
    // risiko Rp2.000.000 / jarak 250 = 8.000 lembar
    expect(positionSize(cfg, 100_000_000, 5_000, 4_750)).toBe(8_000);
    // jarak sangat kecil → dibatasi kas
    expect(positionSize(cfg, 100_000_000, 5_000, 4_999)).toBe(roundDownToLot(100_000_000 / (5_000 * 1.0015), 100));
  });

  it("lot pecahan crypto & lot 1 saham US", () => {
    expect(roundDownToLot(0.123456, 0.0001)).toBe(0.1234);
    expect(roundDownToLot(12.9, 1)).toBe(12);
    expect(roundDownToLot(-1, 1)).toBe(0);
  });

  it("mode risk tanpa SL strategi memasang stop proteksi 2×ATR", () => {
    const bars = fromCloses(Array.from({ length: 40 }, (_, i) => 100 + i));
    const strat = scripted([30], [], { atr: () => 2 });
    const r = runBacktest(bars, { ...idxCfg({ sizing: "risk", lotSize: 1 }) }, strat);
    expect(r.trades[0].stopLoss).toBeCloseTo(r.trades[0].entryPrice - PROTECTIVE_STOP_ATR * 2, 6);
  });
});

describe("KPI", () => {
  const trade = (id: number, netPnl: number, returnPct: number): BacktestTrade => ({
    id, entryTime: 0, exitTime: 0, entryIndex: 0, exitIndex: 0, entryPrice: 1, exitPrice: 1, qty: 1, grossPnl: netPnl, fees: 1, netPnl, returnPct, exitReason: "SIGNAL", barsHeld: 1, stopLoss: null, takeProfit: null,
  });
  const curve: EquityPoint[] = [
    { time: 1, equity: 1000, drawdownPct: 0 },
    { time: 2, equity: 1200, drawdownPct: 0 },
    { time: 3, equity: 900, drawdownPct: -25 },
    { time: 4, equity: 1100, drawdownPct: (1100 / 1200 - 1) * 100 },
  ];
  const s = computeStats([trade(1, 300, 30), trade(2, -100, -10), trade(3, 100, 10), trade(4, -200, -20)], curve, 1000);

  it("win rate, profit factor, net profit, drawdown", () => {
    expect(s).toMatchObject({ totalTrades: 4, wins: 2, losses: 2, winRatePct: 50, profitFactor: 1.33, netProfit: 100, netProfitPct: 10, maxDrawdownPct: -25 });
  });

  it("avg win/loss, expectancy, best/worst, total fee", () => {
    expect(s).toMatchObject({ avgWinPct: 20, avgLossPct: -15, expectancyPct: 2.5, bestTradePct: 30, worstTradePct: -20, totalFees: 4, finalEquity: 1100 });
  });

  it("tanpa trade kalah → profit factor null; tanpa trade → nol", () => {
    expect(computeStats([trade(1, 50, 5)], curve, 1000).profitFactor).toBeNull();
    expect(computeStats([], [], 1000)).toMatchObject({ totalTrades: 0, winRatePct: 0, profitFactor: null, netProfit: 0, maxDrawdownPct: 0 });
  });

  it("drawdownPct di kurva ekuitas dihitung dari puncak berjalan", () => {
    const closes = [100, 110, 120, 90, 95, 130, 100];
    const r = runBacktest(fromCloses(closes, 0), { ...idxCfg({ lotSize: 1, initialCapital: 100 }), buyFeePct: 0, sellFeePct: 0 }, scripted([0]));
    // 1 unit dibeli di open bar1 = 100 → ekuitas = close
    expect(r.equityCurve.map((p) => p.equity)).toEqual([100, 110, 120, 90, 95, 130, 100]);
    expect(r.equityCurve[3].drawdownPct).toBeCloseTo(-25, 6);
    expect(r.stats.maxDrawdownPct).toBe(-25);
    expect(r.equityCurve[6].drawdownPct).toBeCloseTo((100 / 130 - 1) * 100, 6);
  });
});

describe("empat strategi", () => {
  const usd = (id: BacktestConfig["strategyId"], patch: Partial<BacktestConfig> = {}): BacktestConfig => ({ ...defaultConfig("US", id), sizing: "equity", ...patch });

  it("EMA_CROSS: entry setelah golden cross, exit setelah death cross", () => {
    const closes = [...Array.from({ length: 40 }, (_, i) => 200 - i * 2), ...Array.from({ length: 40 }, (_, i) => 120 + i * 3), ...Array.from({ length: 40 }, (_, i) => 240 - i * 3)];
    const bars = fromCloses(closes);
    const r = runBacktest(bars, usd("EMA_CROSS"));
    const c = bars.map((b) => b.close);
    const f = ema(c, 9);
    const s = ema(c, 21);
    expect(r.trades.length).toBeGreaterThanOrEqual(1);
    const t = r.trades[0];
    const sig = t.entryIndex - 1;
    expect(f[sig]! > s[sig]! && f[sig - 1]! <= s[sig - 1]!).toBe(true);
    expect(t.entryPrice).toBe(bars[t.entryIndex].open);
    expect(t.exitReason).toBe("SIGNAL");
    const xs = t.exitIndex - 1;
    expect(f[xs]! < s[xs]! && f[xs - 1]! >= s[xs - 1]!).toBe(true);
    expect(t.netPnl).toBeGreaterThan(0);
  });

  it("RSI_REVERSION: entry saat RSI naik menembus 30, exit saat RSI > 65", () => {
    const closes = [...Array(30).fill(100).map((v, i) => v + Math.sin(i) * 0.5), ...Array.from({ length: 15 }, (_, i) => 99 - i * 2), ...Array.from({ length: 25 }, (_, i) => 72 + i * 2)];
    const bars = fromCloses(closes, 0.3);
    const r = runBacktest(bars, usd("RSI_REVERSION"));
    const rs = rsi(bars.map((b) => b.close), 14);
    expect(r.trades.length).toBeGreaterThanOrEqual(1);
    const t = r.trades[0];
    expect(rs[t.entryIndex - 2]! < 30 && rs[t.entryIndex - 1]! >= 30).toBe(true);
    if (t.exitReason === "SIGNAL") expect(rs[t.exitIndex - 1]!).toBeGreaterThan(65);
  });

  it("BREAKOUT_20: entry saat close > high 20 bar, exit saat close < low 10 bar", () => {
    const closes = [...Array.from({ length: 30 }, (_, i) => 100 + Math.sin(i) * 2), 105, 108, 112, 115, 118, 120, 119, 117, 110, 104, 98, 95, 94];
    const bars = fromCloses(closes, 0.5);
    const r = runBacktest(bars, usd("BREAKOUT_20"));
    const t = r.trades[0];
    const sig = t.entryIndex - 1;
    expect(bars[sig].close).toBeGreaterThan(Math.max(...bars.slice(sig - 20, sig).map((b) => b.high)));
    expect(t.exitReason).toBe("SIGNAL");
    const xs = t.exitIndex - 1;
    expect(bars[xs].close).toBeLessThan(Math.min(...bars.slice(xs - 10, xs).map((b) => b.low)));
  });

  it("TRIPLE_BARRIER: TP +2.5×ATR, SL −1.25×ATR dari ATR bar sinyal, maks. 20 bar", () => {
    const closes = Array.from({ length: 260 }, (_, i) => 100 * 1.003 ** i * (1 + Math.sin(i / 3) * 0.03));
    const bars = fromCloses(closes, 1);
    const r = runBacktest(bars, usd("TRIPLE_BARRIER"));
    const a = atr(bars, 14);
    expect(r.trades.length).toBeGreaterThan(3);
    for (const t of r.trades) {
      const x = a[t.entryIndex - 1]!;
      expect(t.takeProfit).toBeCloseTo(t.entryPrice + TB_TP_ATR * x, 6);
      expect(t.stopLoss).toBeCloseTo(t.entryPrice - TB_SL_ATR * x, 6);
      expect(t.barsHeld).toBeLessThanOrEqual(TB_MAX_BARS);
      if (t.exitReason === "TP") expect(t.exitPrice).toBeGreaterThanOrEqual(t.takeProfit! - 1e-9);
      if (t.exitReason === "SL") expect(t.exitPrice).toBeLessThanOrEqual(t.stopLoss! + 1e-9);
    }
    expect(new Set(r.trades.map((t) => t.exitReason)).size).toBeGreaterThan(1);
  });

  it("override SL%/TP% manual menggantikan level strategi", () => {
    const closes = Array.from({ length: 260 }, (_, i) => 100 * 1.003 ** i * (1 + Math.sin(i / 3) * 0.03));
    const r = runBacktest(fromCloses(closes, 1), usd("TRIPLE_BARRIER", { stopLossPct: 3, takeProfitPct: 6 }));
    for (const t of r.trades) {
      expect(t.stopLoss).toBeCloseTo(t.entryPrice * 0.97, 6);
      expect(t.takeProfit).toBeCloseTo(t.entryPrice * 1.06, 6);
    }
  });

  it("deterministik & tidak terpengaruh data masa depan", () => {
    const closes = Array.from({ length: 200 }, (_, i) => 100 + Math.sin(i / 5) * 10 + i * 0.1);
    const bars = fromCloses(closes);
    for (const id of Object.keys(STRATEGIES) as BacktestConfig["strategyId"][]) {
      const full = runBacktest(bars, usd(id));
      const cut = runBacktest(bars.slice(0, 150), usd(id));
      // Trade yang sudah selesai sebelum bar 149 harus identik.
      const done = (ts: BacktestTrade[]) => ts.filter((t) => t.exitIndex < 148).map((t) => [t.entryIndex, t.exitIndex, t.exitReason, t.entryPrice, t.exitPrice]);
      expect(done(cut.trades)).toEqual(done(full.trades));
      expect(runBacktest(bars, usd(id))).toEqual(full);
    }
  });

  it("default per pasar", () => {
    expect(defaultConfig("IDX")).toMatchObject({ initialCapital: 100_000_000, buyFeePct: 0.15, sellFeePct: 0.25, lotSize: 100, riskPerTradePct: 2 });
    expect(defaultConfig("US")).toMatchObject({ initialCapital: 10_000, buyFeePct: 0.1, sellFeePct: 0.1, lotSize: 1 });
    expect(defaultConfig("CRYPTO")).toMatchObject({ initialCapital: 10_000, lotSize: 0.0001 });
  });
});

describe("compareAllStrategies", () => {
  it("menjalankan 4 strategi dengan modal/fee/risk yang sama, urut netProfitPct tertinggi", () => {
    const closes = Array.from({ length: 260 }, (_, i) => 1_000 + 180 * Math.sin(i / 11) + i * 1.5);
    const bars = fromCloses(closes, 8);
    const base = { ...defaultConfig("IDX"), initialCapital: 50_000_000, riskPerTradePct: 1.5, stopLossPct: 4 };
    const rows = compareAllStrategies(bars, base);
    expect(rows.map((r) => r.strategyId).sort()).toEqual(["BREAKOUT_20", "CYCLE_DSS", "EMA_CROSS", "IDX_PULLBACK", "LUNAR_REJECTION", "RSI_REVERSION", "SMC_SWEEP_FVG", "TRIPLE_BARRIER"]);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].result.stats.netProfitPct).toBeGreaterThanOrEqual(rows[i].result.stats.netProfitPct);
    for (const r of rows) {
      expect(r.result.config).toEqual({ ...base, strategyId: r.strategyId });
      expect(r.result).toEqual(runBacktest(bars, { ...base, strategyId: r.strategyId }));
      expect(r.name.length).toBeGreaterThan(3);
    }
  });
});
