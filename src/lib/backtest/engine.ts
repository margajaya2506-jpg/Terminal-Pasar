/**
 * Engine backtest long-only, satu posisi sekaligus.
 *
 * Aturan simulasi (jujur, tanpa look-ahead):
 * - Sinyal dihitung di close bar `i`, eksekusi entry/exit sinyal di OPEN bar `i + 1`.
 * - SL/TP diperiksa intrabar mulai bar entry. Gap melewati level → keluar di open (harga nyata).
 *   SL & TP tersentuh di candle yang sama → SL dianggap lebih dulu (konservatif).
 * - Batas waktu (triple-barrier): keluar di close bar ke-N sejak entry (alasan TIME).
 * - Posisi yang masih terbuka di bar terakhir ditutup di close terakhir (alasan END).
 * - Fee beli/jual dipotong dari kas; jumlah unit dibulatkan ke bawah ke kelipatan `lotSize`.
 */
import type { MarketCode, OhlcBar } from "@/data/types";
import { STRATEGIES } from "./strategies";
import type { BacktestConfig, BacktestResult, BacktestStats, BacktestTrade, EquityPoint, ExitReason, PreparedStrategy, StrategyId } from "./types";

/** Jarak stop proteksi (× ATR14) untuk mode risk bila strategi & override tidak memberi SL. */
export const PROTECTIVE_STOP_ATR = 2;

/** Default per pasar: IDX modal Rp100 jt, fee 0,15%/0,25%, lot 100; US/Crypto modal 10.000, fee 0,1%/0,1%. */
export function defaultConfig(market: MarketCode | string, strategyId: StrategyId = "EMA_CROSS"): BacktestConfig {
  const idx = market === "IDX";
  return {
    strategyId,
    initialCapital: idx ? 100_000_000 : 10_000,
    sizing: "risk",
    riskPerTradePct: 2,
    allocationPct: 100,
    buyFeePct: idx ? 0.15 : 0.1,
    sellFeePct: idx ? 0.25 : 0.1,
    stopLossPct: null,
    takeProfitPct: null,
    lotSize: idx ? 100 : market === "CRYPTO" ? 0.0001 : 1,
  };
}

/** Bulatkan ke bawah ke kelipatan lot (aman untuk lot pecahan seperti 0.0001). */
export function roundDownToLot(qty: number, lot: number): number {
  if (!(qty > 0) || !(lot > 0)) return 0;
  const units = Math.floor(qty / lot + 1e-9);
  const decimals = Math.max(0, Math.ceil(-Math.log10(lot)));
  return Number((units * lot).toFixed(decimals));
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;

/** Ukuran posisi: risk = (ekuitas × risk%) ÷ jarak stop, dibatasi kas; equity = ekuitas × alokasi%. */
export function positionSize(cfg: BacktestConfig, cash: number, entryPrice: number, stopLoss: number | null): number {
  const costPerUnit = entryPrice * (1 + cfg.buyFeePct / 100);
  const maxByCash = cash / costPerUnit;
  let qty: number;
  if (cfg.sizing === "risk" && stopLoss !== null && stopLoss < entryPrice) {
    qty = Math.min((cash * cfg.riskPerTradePct) / 100 / (entryPrice - stopLoss), maxByCash);
  } else {
    qty = Math.min((cash * cfg.allocationPct) / 100 / costPerUnit, maxByCash);
  }
  return roundDownToLot(qty, cfg.lotSize);
}

/** `strategy` opsional untuk menyuntik sinyal kustom (dipakai test). */
export function runBacktest(bars: readonly OhlcBar[], cfg: BacktestConfig, strategy?: PreparedStrategy): BacktestResult {
  const strat = strategy ?? STRATEGIES[cfg.strategyId].prepare(bars);
  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];
  let cash = cfg.initialCapital;
  let peak = cfg.initialCapital;
  let pos: { entryIndex: number; entryPrice: number; qty: number; buyFee: number; sl: number | null; tp: number | null } | null = null;
  let pendingEntry = false;
  let pendingExit = false;

  const close = (i: number, price: number, reason: ExitReason) => {
    if (!pos) return;
    const sellFee = pos.qty * price * (cfg.sellFeePct / 100);
    const gross = pos.qty * (price - pos.entryPrice);
    const net = gross - pos.buyFee - sellFee;
    cash += pos.qty * price - sellFee;
    trades.push({
      id: trades.length + 1,
      entryTime: bars[pos.entryIndex].time,
      exitTime: bars[i].time,
      entryIndex: pos.entryIndex,
      exitIndex: i,
      entryPrice: pos.entryPrice,
      exitPrice: price,
      qty: pos.qty,
      grossPnl: gross,
      fees: pos.buyFee + sellFee,
      netPnl: net,
      returnPct: (net / (pos.qty * pos.entryPrice + pos.buyFee)) * 100,
      exitReason: reason,
      barsHeld: i - pos.entryIndex + 1,
      stopLoss: pos.sl,
      takeProfit: pos.tp,
    });
    pos = null;
  };

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];

    // 1) Eksekusi order dari sinyal close bar sebelumnya, di open bar ini.
    if (pendingExit && pos) close(i, b.open, "SIGNAL");
    pendingExit = false;
    if (pendingEntry && !pos) {
      const entryPrice = b.open;
      const sig = i - 1;
      const own = strat.levels?.(sig, entryPrice) ?? { stopLoss: null, takeProfit: null };
      let sl = cfg.stopLossPct !== null ? entryPrice * (1 - cfg.stopLossPct / 100) : own.stopLoss;
      const tp = cfg.takeProfitPct !== null ? entryPrice * (1 + cfg.takeProfitPct / 100) : own.takeProfit;
      if (sl === null && cfg.sizing === "risk") {
        const a = strat.atr(sig);
        if (a !== null && a > 0) sl = entryPrice - PROTECTIVE_STOP_ATR * a;
      }
      const qty = positionSize(cfg, cash, entryPrice, sl);
      if (qty > 0) {
        const buyFee = qty * entryPrice * (cfg.buyFeePct / 100);
        cash -= qty * entryPrice + buyFee;
        pos = { entryIndex: i, entryPrice, qty, buyFee, sl, tp };
      }
    }
    pendingEntry = false;

    // 2) SL/TP intrabar (gap → open; SL & TP di candle yang sama → SL dulu).
    if (pos) {
      const { sl, tp } = pos;
      if (sl !== null && b.open <= sl) close(i, b.open, "SL");
      else if (tp !== null && b.open >= tp) close(i, b.open, "TP");
      else if (sl !== null && b.low <= sl) close(i, sl, "SL");
      else if (tp !== null && b.high >= tp) close(i, tp, "TP");
    }

    // 3) Batas waktu di close.
    if (pos && strat.maxBars && i - pos.entryIndex + 1 >= strat.maxBars) close(i, b.close, "TIME");

    // 4) Sinyal di close bar ini → dieksekusi di open bar berikutnya.
    if (i < bars.length - 1 && i >= strat.warmup) {
      if (pos && strat.exit(i)) pendingExit = true;
      else if (!pos && strat.entry(i)) pendingEntry = true;
    }

    // 5) Posisi terbuka di bar terakhir → tutup di close.
    if (i === bars.length - 1 && pos) close(i, b.close, "END");

    const equity = cash + (pos ? pos.qty * b.close : 0);
    peak = Math.max(peak, equity);
    equityCurve.push({ time: b.time, equity, drawdownPct: peak > 0 ? ((equity - peak) / peak) * 100 : 0 });
  }

  return { config: cfg, trades, equityCurve, stats: computeStats(trades, equityCurve, cfg.initialCapital), warmupBars: strat.warmup };
}

/** KPI dari daftar trade & kurva ekuitas (dipisah agar bisa diuji langsung). */
export function computeStats(trades: readonly BacktestTrade[], curve: readonly EquityPoint[], initialCapital: number): BacktestStats {
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl < 0);
  const grossWin = wins.reduce((a, t) => a + t.netPnl, 0);
  const grossLoss = losses.reduce((a, t) => a + t.netPnl, 0);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
  const finalEquity = curve.length ? curve[curve.length - 1].equity : initialCapital;
  const returns = trades.map((t) => t.returnPct);
  return {
    totalTrades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRatePct: trades.length ? r2((wins.length / trades.length) * 100) : 0,
    profitFactor: grossLoss < 0 ? r2(grossWin / Math.abs(grossLoss)) : null,
    netProfit: r2(finalEquity - initialCapital),
    netProfitPct: r2(((finalEquity - initialCapital) / initialCapital) * 100),
    maxDrawdownPct: r2(curve.reduce((m, p) => Math.min(m, p.drawdownPct), 0)),
    avgWinPct: r2(mean(wins.map((t) => t.returnPct))),
    avgLossPct: r2(mean(losses.map((t) => t.returnPct))),
    expectancyPct: r2(mean(returns)),
    bestTradePct: r2(returns.length ? Math.max(...returns) : 0),
    worstTradePct: r2(returns.length ? Math.min(...returns) : 0),
    totalFees: r4(trades.reduce((a, t) => a + t.fees, 0)),
    finalEquity: r2(finalEquity),
  };
}

export interface StrategyComparisonRow {
  strategyId: StrategyId;
  name: string;
  result: BacktestResult;
}

/**
 * Jalankan keempat strategi dengan modal, sizing, fee, SL/TP, dan lot yang sama (`baseConfig`),
 * urut `netProfitPct` tertinggi (seri → profit factor, lalu drawdown lebih dangkal).
 */
export function compareAllStrategies(bars: readonly OhlcBar[], baseConfig: BacktestConfig): StrategyComparisonRow[] {
  const ids = Object.keys(STRATEGIES) as StrategyId[];
  return ids
    .map((id) => ({ strategyId: id, name: STRATEGIES[id].label, result: runBacktest(bars, { ...baseConfig, strategyId: id }) }))
    .sort((a, b) => {
      const sa = a.result.stats;
      const sb = b.result.stats;
      if (sb.netProfitPct !== sa.netProfitPct) return sb.netProfitPct - sa.netProfitPct;
      const pa = sa.profitFactor ?? (sa.wins > 0 ? Infinity : 0);
      const pb = sb.profitFactor ?? (sb.wins > 0 ? Infinity : 0);
      if (pb !== pa) return pb > pa ? 1 : -1;
      return sb.maxDrawdownPct - sa.maxDrawdownPct;
    });
}
