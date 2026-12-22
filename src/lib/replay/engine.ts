/**
 * Engine Bar Replay + paper trading manual (pure TypeScript, immutable).
 *
 * Konsisten dengan Strategy Backtester: tipe trade `BacktestTrade`, `computeStats`, fee & lot dari `defaultConfig`.
 * - BUY/SELL manual dieksekusi di close bar yang sedang tampil (bar terakhir replay).
 * - Saat maju satu candle (`stepBar`), SL/TP diperiksa intrabar: gap melewati level → keluar di open;
 *   SL & TP tersentuh di candle yang sama → SL dianggap lebih dulu (konservatif).
 * - Long-only, satu posisi sekaligus. Jumlah unit dibulatkan ke bawah ke kelipatan lot (100 lembar untuk IDX).
 */
import type { MarketCode, OhlcBar } from "@/data/types";
import { computeStats, defaultConfig, roundDownToLot } from "@/lib/backtest/engine";
import type { BacktestStats, BacktestTrade, EquityPoint, ExitReason } from "@/lib/backtest/types";

export interface ReplayConfig {
  initialCapital: number;
  buyFeePct: number;
  sellFeePct: number;
  lotSize: number;
}

/** Default per pasar, sama dengan backtester: IDX Rp100 jt, fee 0,15%/0,25%, lot 100; lainnya 10.000, 0,1%/0,1%. */
export function defaultReplayConfig(market: MarketCode | string): ReplayConfig {
  const c = defaultConfig(market);
  return { initialCapital: c.initialCapital, buyFeePct: c.buyFeePct, sellFeePct: c.sellFeePct, lotSize: c.lotSize };
}

export interface ReplayPosition {
  qty: number;
  avgPrice: number;
  buyFee: number;
  sl: number | null;
  tp: number | null;
  entryTime: number;
  entryIndex: number;
}

export interface ReplayState {
  initialCapital: number;
  cash: number;
  position: ReplayPosition | null;
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  /** Indeks & bar yang sedang tampil (bar terakhir replay). */
  index: number;
  bar: OhlcBar;
  peak: number;
}

/** Order beli: persen kas (25/50/100) atau jumlah unit langsung. */
export type ReplayOrder = { pct: number } | { qty: number };

export interface ReplayResult {
  state: ReplayState;
  error: string | null;
}

const equityOf = (cash: number, pos: ReplayPosition | null, price: number) => cash + (pos ? pos.qty * price : 0);

function withEquityPoint(s: ReplayState): ReplayState {
  const equity = equityOf(s.cash, s.position, s.bar.close);
  const peak = Math.max(s.peak, equity);
  const point: EquityPoint = { time: s.bar.time, equity, drawdownPct: peak > 0 ? ((equity - peak) / peak) * 100 : 0 };
  const curve = s.equityCurve.length && s.equityCurve[s.equityCurve.length - 1].time === s.bar.time ? [...s.equityCurve.slice(0, -1), point] : [...s.equityCurve, point];
  return { ...s, peak, equityCurve: curve };
}

/** State awal di bar `index` (titik mulai replay). */
export function createReplayState(cfg: ReplayConfig, bar: OhlcBar, index: number): ReplayState {
  return withEquityPoint({ initialCapital: cfg.initialCapital, cash: cfg.initialCapital, position: null, trades: [], equityCurve: [], index, bar, peak: cfg.initialCapital });
}

/** Jumlah unit untuk order (dibulatkan ke lot, dibatasi kas termasuk fee beli). */
export function orderQty(cash: number, price: number, cfg: ReplayConfig, order: ReplayOrder): number {
  const costPerUnit = price * (1 + cfg.buyFeePct / 100);
  if (!(costPerUnit > 0)) return 0;
  const maxByCash = cash / costPerUnit;
  const wanted = "qty" in order ? order.qty : (cash * Math.min(100, Math.max(0, order.pct))) / 100 / costPerUnit;
  return roundDownToLot(Math.min(wanted, maxByCash), cfg.lotSize);
}

/** BUY di close `bar` (bar yang sedang tampil). SL/TP opsional dalam persen dari harga entry. */
export function buyAtBar(state: ReplayState, bar: OhlcBar, cfg: ReplayConfig, order: ReplayOrder, slPct?: number | null, tpPct?: number | null): ReplayResult {
  if (state.position) return { state, error: "Posisi masih terbuka. Jual dulu sebelum membeli lagi." };
  const price = bar.close;
  const qty = orderQty(state.cash, price, cfg, order);
  if (qty <= 0) {
    return { state, error: cfg.lotSize >= 100 ? `Saldo tidak cukup untuk 1 lot (${cfg.lotSize} lembar).` : "Saldo tidak cukup untuk order ini." };
  }
  const buyFee = qty * price * (cfg.buyFeePct / 100);
  const position: ReplayPosition = {
    qty,
    avgPrice: price,
    buyFee,
    sl: slPct != null && slPct > 0 ? price * (1 - slPct / 100) : null,
    tp: tpPct != null && tpPct > 0 ? price * (1 + tpPct / 100) : null,
    entryTime: bar.time,
    entryIndex: state.index,
  };
  return { state: withEquityPoint({ ...state, bar, cash: state.cash - qty * price - buyFee, position }), error: null };
}

/** Tutup posisi di `price` (default close `bar`), potong fee jual, catat trade. */
export function sellAtBar(state: ReplayState, bar: OhlcBar, cfg: ReplayConfig, reason: ExitReason = "MANUAL", price = bar.close): ReplayState {
  const pos = state.position;
  if (!pos) return state;
  const sellFee = pos.qty * price * (cfg.sellFeePct / 100);
  const gross = pos.qty * (price - pos.avgPrice);
  const net = gross - pos.buyFee - sellFee;
  const trade: BacktestTrade = {
    id: state.trades.length + 1,
    entryTime: pos.entryTime,
    exitTime: bar.time,
    entryIndex: pos.entryIndex,
    exitIndex: state.index,
    entryPrice: pos.avgPrice,
    exitPrice: price,
    qty: pos.qty,
    grossPnl: gross,
    fees: pos.buyFee + sellFee,
    netPnl: net,
    returnPct: (net / (pos.qty * pos.avgPrice + pos.buyFee)) * 100,
    exitReason: reason,
    barsHeld: state.index - pos.entryIndex + 1,
    stopLoss: pos.sl,
    takeProfit: pos.tp,
  };
  return withEquityPoint({ ...state, bar, cash: state.cash + pos.qty * price - sellFee, position: null, trades: [...state.trades, trade] });
}

/** Maju satu candle: tampilkan `nextBar`, lalu cek SL/TP intrabar (SL dulu bila keduanya tersentuh). */
export function stepBar(state: ReplayState, nextBar: OhlcBar, cfg: ReplayConfig): ReplayState {
  const s: ReplayState = { ...state, index: state.index + 1, bar: nextBar };
  const pos = s.position;
  if (pos) {
    const { sl, tp } = pos;
    if (sl !== null && nextBar.open <= sl) return sellAtBar(s, nextBar, cfg, "SL", nextBar.open);
    if (tp !== null && nextBar.open >= tp) return sellAtBar(s, nextBar, cfg, "TP", nextBar.open);
    if (sl !== null && nextBar.low <= sl) return sellAtBar(s, nextBar, cfg, "SL", sl);
    if (tp !== null && nextBar.high >= tp) return sellAtBar(s, nextBar, cfg, "TP", tp);
  }
  return withEquityPoint(s);
}

export interface ReplaySummary {
  equity: number;
  cash: number;
  unrealizedPnl: number;
  realizedPnl: number;
  wins: number;
  losses: number;
  winRatePct: number;
  /** (ekuitas − modal) ÷ modal, termasuk posisi terbuka (mark-to-market di close bar tampil). */
  netProfitPct: number;
  stats: BacktestStats;
}

export function replaySummary(state: ReplayState): ReplaySummary {
  const pos = state.position;
  const equity = equityOf(state.cash, pos, state.bar.close);
  const unrealizedPnl = pos ? pos.qty * state.bar.close - (pos.qty * pos.avgPrice + pos.buyFee) : 0;
  const realizedPnl = state.trades.reduce((a, t) => a + t.netPnl, 0);
  const stats = computeStats(state.trades, state.equityCurve, state.initialCapital);
  return {
    equity,
    cash: state.cash,
    unrealizedPnl,
    realizedPnl,
    wins: stats.wins,
    losses: stats.losses,
    winRatePct: stats.winRatePct,
    netProfitPct: Math.round(((equity - state.initialCapital) / state.initialCapital) * 10_000) / 100,
    stats,
  };
}

/** Kecepatan Play: 1x = 700 ms, 2x = 350 ms, 5x = 140 ms per candle. */
export const REPLAY_SPEEDS = { "1x": 700, "2x": 350, "5x": 140 } as const;
export type ReplaySpeed = keyof typeof REPLAY_SPEEDS;

/** Titik mulai default: 50% jumlah bar, dibatasi agar ada histori & ruang maju. */
export function defaultReplayStart(barCount: number): number {
  if (barCount < 3) return Math.max(0, barCount - 1);
  return Math.min(barCount - 2, Math.max(1, Math.floor(barCount * 0.5)));
}
