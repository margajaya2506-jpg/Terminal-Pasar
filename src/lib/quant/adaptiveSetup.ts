/**
 * Auto Setup adaptif per timeframe: level Entry / Stop loss / Target 1 / Target 2 dihitung langsung dari bar chart aktif
 * (ATR14 interval itu sendiri), bukan dari ATR harian.
 *
 * Mode otomatis: 1m/5m → SCALP, 15m–4H → INTRADAY, 1D/1W → SWING (bisa di-override).
 * Bias LONG/SHORT dari struktur lokal: EMA9 vs EMA21 dan posisi close terhadap EMA21.
 * IDX dibulatkan ke fraksi BEI dengan jarak minimal 1 tick antar level.
 */
import type { ChartInterval, MarketCode, OhlcBar } from "@/data/types";
import { atr, ema } from "@/lib/ta/indicators";
import { idxTickSize, roundToTick } from "./ticks";

export type SetupMode = "SCALP" | "INTRADAY" | "SWING";
export type SetupModeOverride = "AUTO" | SetupMode;
export type SetupBias = "LONG" | "SHORT";
export type SetupBiasOverride = "AUTO" | SetupBias;
export type MtfAlignment = "ALIGNED" | "COUNTER_TREND";

export const SETUP_BIAS_LABEL: Record<SetupBiasOverride, string> = { AUTO: "Auto", LONG: "LONG", SHORT: "SHORT" };

/** Higher timeframe untuk cek searah tren: 1m→15m, 5m/15m→1H, 30m→4H, 1H/4H→1D, 1D→1W, 1W→tidak ada. */
export function higherTimeframeFor(interval: ChartInterval): ChartInterval | null {
  switch (interval) {
    case "1m":
      return "15m";
    case "5m":
    case "15m":
      return "1H";
    case "30m":
      return "4H";
    case "1H":
    case "4H":
      return "1D";
    case "1D":
      return "1W";
    default:
      return null;
  }
}

/** Bandingkan arah setup aktif dengan bias timeframe besar; `null` bila bias HTF belum diketahui. */
export function evaluateMtfAlignment(setupBias: SetupBias, htfBias: SetupBias | null): MtfAlignment | null {
  if (!htfBias) return null;
  return setupBias === htfBias ? "ALIGNED" : "COUNTER_TREND";
}

/** Kelipatan ATR14 untuk SL, TP1, dan TP2 per mode. */
export const SETUP_MULTIPLIERS: Record<SetupMode, { sl: number; tp1: number; tp2: number }> = {
  SCALP: { sl: 1.0, tp1: 1.5, tp2: 2.5 },
  INTRADAY: { sl: 1.25, tp1: 2.0, tp2: 3.25 },
  SWING: { sl: 1.25, tp1: 2.5, tp2: 4.0 },
};

export const SETUP_MODE_LABEL: Record<SetupModeOverride, string> = { AUTO: "Auto", SCALP: "Scalp", INTRADAY: "Intraday", SWING: "Swing" };

/** ATR14 butuh 15 bar, EMA21 butuh 21 bar. */
export const MIN_SETUP_BARS = 22;

export function modeForInterval(interval: ChartInterval): SetupMode {
  if (interval === "1m" || interval === "5m") return "SCALP";
  if (interval === "1D" || interval === "1W") return "SWING";
  return "INTRADAY";
}

export interface AdaptiveSetupInput {
  bars: readonly OhlcBar[];
  interval: ChartInterval;
  market: MarketCode;
  decimals: number;
  modeOverride?: SetupModeOverride;
  /** `LONG`/`SHORT` memaksa arah level (mis. buy on dip / sell on rally); `AUTO` = bias lokal EMA9/EMA21. */
  biasOverride?: SetupBiasOverride;
}

export interface AdaptiveSetup {
  mode: SetupMode;
  /** Arah level yang dipakai (bias lokal, atau override manual). */
  bias: SetupBias;
  /** Bias lokal EMA9/EMA21 dari bar aktif (sebelum override). */
  autoBias: SetupBias;
  biasOverridden: boolean;
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  atr: number;
  /** Reward:risk TP1 dan TP2 terhadap jarak SL (setelah pembulatan tick). */
  rr1: number;
  rr2: number;
  /** Jarak bertanda dari Entry, % (LONG: SL negatif, TP positif; SHORT sebaliknya). */
  slPct: number;
  tp1Pct: number;
  tp2Pct: number;
}

/** Ukuran tick satu langkah ke atas/bawah dari harga valid `p`. */
export function tickStep(p: number, dir: 1 | -1, market: MarketCode, decimals: number): number {
  if (market === "IDX") return dir === 1 ? idxTickSize(p) : idxTickSize(Math.max(1, p - 1));
  return 10 ** -decimals;
}

const fix = (v: number, market: MarketCode, decimals: number) => (market === "IDX" ? Math.round(v) : Number(v.toFixed(decimals)));

/** Bias dari EMA9 vs EMA21 dan close vs EMA21 (bila keduanya tidak sepakat, EMA9 vs EMA21 yang menentukan). */
export function localBias(bars: readonly OhlcBar[]): SetupBias | null {
  const closes = bars.map((b) => b.close);
  const e9 = ema(closes, 9).at(-1);
  const e21 = ema(closes, 21).at(-1);
  if (e9 == null || e21 == null) return null;
  const close = closes[closes.length - 1];
  if (e9 > e21 && close >= e21) return "LONG";
  if (e9 < e21 && close < e21) return "SHORT";
  return e9 >= e21 ? "LONG" : "SHORT";
}

/** `null` bila bar kurang dari `MIN_SETUP_BARS` atau ATR tidak valid. */
export function computeAdaptiveSetup(input: AdaptiveSetupInput): AdaptiveSetup | null {
  const { bars, interval, market, decimals } = input;
  if (bars.length < MIN_SETUP_BARS) return null;
  const a = atr(bars, 14).at(-1);
  const autoBias = localBias(bars);
  if (a == null || !(a > 0) || !autoBias) return null;
  const biasOverridden = input.biasOverride === "LONG" || input.biasOverride === "SHORT";
  const bias: SetupBias = biasOverridden ? (input.biasOverride as SetupBias) : autoBias;
  const mode = !input.modeOverride || input.modeOverride === "AUTO" ? modeForInterval(interval) : input.modeOverride;
  const m = SETUP_MULTIPLIERS[mode];
  const dir = bias === "LONG" ? 1 : -1;
  const round = (p: number, r: "up" | "down" | "nearest") => fix(roundToTick(p, market, decimals, r), market, decimals);
  const step = (p: number, d: 1 | -1) => fix(p + d * tickStep(p, d, market, decimals), market, decimals);

  const entry = round(bars[bars.length - 1].close, "nearest");
  // SL dibulatkan menjauhi entry (konservatif), target ke tick terdekat.
  let stopLoss = round(entry - dir * m.sl * a, dir === 1 ? "down" : "up");
  let target1 = round(entry + dir * m.tp1 * a, "nearest");
  let target2 = round(entry + dir * m.tp2 * a, "nearest");
  // Pengaman jarak minimal 1 tick (penting untuk ATR kecil / saham harga rendah).
  if (dir * (entry - stopLoss) < tickStep(entry, (-dir) as 1 | -1, market, decimals) - 1e-12) stopLoss = step(entry, (-dir) as 1 | -1);
  if (dir * (target1 - entry) < tickStep(entry, dir as 1 | -1, market, decimals) - 1e-12) target1 = step(entry, dir as 1 | -1);
  if (dir * (target2 - target1) < tickStep(target1, dir as 1 | -1, market, decimals) - 1e-12) target2 = step(target1, dir as 1 | -1);
  if (stopLoss <= 0) stopLoss = market === "IDX" ? 1 : 10 ** -decimals;

  const risk = Math.abs(entry - stopLoss);
  const pct = (v: number) => Math.round(((v - entry) / entry) * 10_000) / 100;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    mode,
    bias,
    autoBias,
    biasOverridden,
    entry,
    stopLoss,
    target1,
    target2,
    atr: a,
    rr1: risk > 0 ? r2(Math.abs(target1 - entry) / risk) : 0,
    rr2: risk > 0 ? r2(Math.abs(target2 - entry) / risk) : 0,
    slPct: pct(stopLoss),
    tp1Pct: pct(target1),
    tp2Pct: pct(target2),
  };
}

/** Teks ringkas legend, mis. `SCALP · LONG · SL −0.4% · TP1 +0.7% · TP2 +1.2%`. */
export function setupSummary(s: Pick<AdaptiveSetup, "mode" | "bias" | "slPct" | "tp1Pct" | "tp2Pct">): string {
  const f = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 2 : 1).replace(/\.?0+$/, "")}%`;
  return `${s.mode} · ${s.bias} · SL ${f(s.slPct)} · TP1 ${f(s.tp1Pct)} · TP2 ${f(s.tp2Pct)}`;
}
