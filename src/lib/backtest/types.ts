/** Tipe Strategy Backtester (pure TypeScript). */

export type StrategyId = "EMA_CROSS" | "RSI_REVERSION" | "BREAKOUT_20" | "TRIPLE_BARRIER" | "IDX_PULLBACK" | "CYCLE_DSS" | "LUNAR_REJECTION" | "SMC_SWEEP_FVG";
export type SizingMode = "risk" | "equity";
/** `MANUAL` = ditutup manual di Bar Replay (paper trading). */
export type ExitReason = "TP" | "SL" | "SIGNAL" | "TIME" | "END" | "MANUAL";

export interface BacktestConfig {
  strategyId: StrategyId;
  initialCapital: number;
  /** `risk`: besar posisi dari risiko per trade terhadap jarak stop; `equity`: alokasi % ekuitas tetap. */
  sizing: SizingMode;
  /** Persen ekuitas yang dipertaruhkan per trade (mode `risk`). Default 2. */
  riskPerTradePct: number;
  /** Persen ekuitas yang dibelikan per trade (mode `equity`). Default 100. */
  allocationPct: number;
  buyFeePct: number;
  sellFeePct: number;
  /** Override manual (persen dari harga entry); `null` = pakai aturan strategi. */
  stopLossPct: number | null;
  takeProfitPct: number | null;
  /** Kelipatan jumlah unit: 100 lembar untuk IDX, 1 untuk saham US, pecahan untuk crypto. */
  lotSize: number;
}

export interface BacktestTrade {
  id: number;
  entryTime: number;
  exitTime: number;
  entryIndex: number;
  exitIndex: number;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  grossPnl: number;
  fees: number;
  netPnl: number;
  /** Net PnL terhadap modal yang dipakai (harga × qty + fee beli), %. */
  returnPct: number;
  exitReason: ExitReason;
  barsHeld: number;
  stopLoss: number | null;
  takeProfit: number | null;
}

export interface EquityPoint {
  time: number;
  equity: number;
  /** Drawdown dari puncak sebelumnya (≤ 0), %. */
  drawdownPct: number;
}

export interface BacktestStats {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  /** Total net profit trade menang ÷ |total net loss trade kalah|; `null` bila tidak ada trade kalah. */
  profitFactor: number | null;
  netProfit: number;
  netProfitPct: number;
  /** Drawdown terdalam kurva ekuitas (≤ 0), %. */
  maxDrawdownPct: number;
  avgWinPct: number;
  avgLossPct: number;
  /** Rata-rata return per trade, %. */
  expectancyPct: number;
  bestTradePct: number;
  worstTradePct: number;
  totalFees: number;
  finalEquity: number;
}

export interface BacktestResult {
  config: BacktestConfig;
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  stats: BacktestStats;
  /** Bar pertama tempat sinyal bisa dihitung (warm-up indikator). */
  warmupBars: number;
}

/** Hasil `prepare` strategi untuk satu deret bar. Semua dihitung di close bar `i` (tanpa melihat masa depan). */
export interface PreparedStrategy {
  warmup: number;
  /** Sinyal entry di close bar `i` (eksekusi di open bar `i + 1`). */
  entry: (i: number) => boolean;
  /** Sinyal exit di close bar `i` (eksekusi di open bar `i + 1`). */
  exit: (i: number) => boolean;
  /** Level SL/TP bawaan strategi, dari data s.d. close bar sinyal `i` dan harga entry. */
  levels?: (i: number, entryPrice: number) => { stopLoss: number | null; takeProfit: number | null };
  /** Batas waktu (jumlah bar dipegang), mis. 20 untuk triple-barrier. */
  maxBars?: number;
  /** ATR di close bar `i` (untuk stop proteksi mode risk). */
  atr: (i: number) => number | null;
}
