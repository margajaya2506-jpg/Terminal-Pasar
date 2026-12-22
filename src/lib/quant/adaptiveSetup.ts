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
import { INTERVAL_SECONDS } from "@/lib/market/intervals";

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
  /**
   * `true` = level dihitung dari candle terakhir yang sudah tutup (`bars.slice(0, -1)`), sehingga Entry/SL/TP tidak ikut
   * bergeser selama candle live masih bergerak. Supercharts memakai `true` saat pasar live dan `false` saat Bar Replay.
   * Default fungsi `false` (perilaku lama: bar terakhir apa adanya).
   */
  useClosedCandle?: boolean;
  /**
   * Opsional, detik epoch. Bila diisi dan candle terakhir sudah lewat masa intervalnya + toleransi jam
   * (mis. akhir pekan untuk 1D, atau setelah bursa tutup), candle terakhir dianggap sudah tutup sehingga tetap dipakai.
   */
  nowSec?: number;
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
  /** Timestamp (detik) candle acuan yang menjadi dasar Entry/ATR/bias. */
  anchorTime: number;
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
  const { interval, market, decimals } = input;
  const bars = setupBars(input);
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
    anchorTime: bars[bars.length - 1].time,
  };
}

/** `true` bila dua setup punya level & atribut yang sama (dipakai untuk menjaga identitas objek antar tick). */
export function sameSetup(a: AdaptiveSetup | null, b: AdaptiveSetup | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(b) as (keyof AdaptiveSetup)[];
  return keys.length === Object.keys(a).length && keys.every((k) => a[k] === b[k]);
}

/** Toleransi jam perangkat (detik) sebelum candle terakhir dianggap sudah tutup lewat `nowSec`. */
export const CLOSED_CANDLE_GRACE_SEC = 120;

/** Bar yang menjadi dasar perhitungan: tanpa candle live terakhir bila `useClosedCandle` (dan bar cukup). */
export function setupBars(input: Pick<AdaptiveSetupInput, "bars" | "interval" | "useClosedCandle" | "nowSec">): readonly OhlcBar[] {
  const { bars } = input;
  if (!input.useClosedCandle || bars.length < MIN_SETUP_BARS + 1) return bars;
  const last = bars[bars.length - 1];
  const sec = INTERVAL_SECONDS[input.interval];
  if (input.nowSec != null && sec > 0 && last.time + sec + CLOSED_CANDLE_GRACE_SEC <= input.nowSec) return bars;
  return bars.slice(0, -1);
}

export type SetupProgressStatus = "ACTIVE" | "HIT_TP1" | "HIT_TP2" | "HIT_SL";

export interface SetupProgress {
  status: SetupProgressStatus;
  /** Profit/rugi bertanda terhadap Entry (%; LONG naik = positif, SHORT turun = positif). */
  unrealizedPct: number;
  /** Timestamp bar tempat status final (TP1/TP2/SL) pertama tersentuh; `null` bila dari harga saat ini / masih aktif. */
  hitTime: number | null;
}

type ProgressLevels = Pick<AdaptiveSetup, "bias" | "entry" | "stopLoss" | "target1" | "target2">;
type ProgressBar = Pick<OhlcBar, "time" | "high" | "low">;

/**
 * Posisi harga terhadap rencana yang dikunci. `barsSinceLock` = bar setelah candle acuan (urut waktu), dipindai high/low-nya.
 * Aturan: dalam satu bar, bila SL dan TP sama-sama tersentuh, SL menang (konservatif). TP2 final; TP1 tetap tercatat
 * (tidak turun kembali ke ACTIVE) dan bisa naik menjadi TP2 pada bar berikutnya. Harga saat ini dicek terakhir.
 */
export function evaluateSetupProgress(setup: ProgressLevels, currentPrice: number, barsSinceLock: readonly ProgressBar[] = []): SetupProgress {
  const long = setup.bias === "LONG";
  const dir = long ? 1 : -1;
  const unrealizedPct = setup.entry > 0 ? Math.round(((currentPrice - setup.entry) / setup.entry) * dir * 10_000) / 100 : 0;
  const hitSl = (hi: number, lo: number) => (long ? lo <= setup.stopLoss : hi >= setup.stopLoss);
  const hitTp = (hi: number, lo: number, t: number) => (long ? hi >= t : lo <= t);
  let tp1: number | null = null;
  const check = (hi: number, lo: number, time: number | null): SetupProgress | null => {
    if (tp1 === null && hitSl(hi, lo)) return { status: "HIT_SL", unrealizedPct, hitTime: time };
    if (hitTp(hi, lo, setup.target2)) return { status: "HIT_TP2", unrealizedPct, hitTime: time };
    if (tp1 === null && hitTp(hi, lo, setup.target1)) tp1 = time ?? -1;
    return null;
  };
  for (const b of barsSinceLock) {
    const r = check(b.high, b.low, b.time);
    if (r) return r;
  }
  if (Number.isFinite(currentPrice)) {
    const r = check(currentPrice, currentPrice, null);
    if (r) return r;
  }
  if (tp1 !== null) return { status: "HIT_TP1", unrealizedPct, hitTime: tp1 === -1 ? null : tp1 };
  return { status: "ACTIVE", unrealizedPct, hitTime: null };
}

/** Teks ringkas legend, mis. `SCALP · LONG · SL −0.4% · TP1 +0.7% · TP2 +1.2%`. */
export function setupSummary(s: Pick<AdaptiveSetup, "mode" | "bias" | "slPct" | "tp1Pct" | "tp2Pct">): string {
  const f = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 2 : 1).replace(/\.?0+$/, "")}%`;
  return `${s.mode} · ${s.bias} · SL ${f(s.slPct)} · TP1 ${f(s.tp1Pct)} · TP2 ${f(s.tp2Pct)}`;
}

export type SetupLevelField = "entry" | "stopLoss" | "target1" | "target2";

/** Urutan level searah posisi: SL → Entry → TP1 → TP2 (LONG naik, SHORT turun). */
const LEVEL_ORDER: readonly SetupLevelField[] = ["stopLoss", "entry", "target1", "target2"];

/** Rasio & persentase turunan dari empat level (pembulatan sama dengan `computeAdaptiveSetup`). */
export function setupMetrics(levels: Pick<AdaptiveSetup, "entry" | "stopLoss" | "target1" | "target2">) {
  const { entry, stopLoss, target1, target2 } = levels;
  const risk = Math.abs(entry - stopLoss);
  const pct = (v: number) => (entry > 0 ? Math.round(((v - entry) / entry) * 10_000) / 100 : 0);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    rr1: risk > 0 ? r2(Math.abs(target1 - entry) / risk) : 0,
    rr2: risk > 0 ? r2(Math.abs(target2 - entry) / risk) : 0,
    slPct: pct(stopLoss),
    tp1Pct: pct(target1),
    tp2Pct: pct(target2),
  };
}

/**
 * Geser satu level (mis. hasil drag di chart) dengan aman: harga dibulatkan ke tick (fraksi BEI untuk IDX, `decimals`
 * untuk aset lain), lalu ditahan agar urutan tidak terbalik dengan jarak minimal 1 tick dari level tetangganya
 * (LONG: SL < Entry < TP1 < TP2, SL > 0; SHORT: SL > Entry > TP1 > TP2, TP2 > 0). Bila tetangga terlalu rapat untuk
 * level itu, nilai lama dipertahankan. R:R dan persentase dihitung ulang; field lain (mode, bias, atr, anchorTime) tetap.
 */
export function updateSetupLevel(setup: AdaptiveSetup, field: SetupLevelField, rawPrice: number, market: MarketCode, decimals: number): AdaptiveSetup {
  if (!Number.isFinite(rawPrice)) return setup;
  const dir: 1 | -1 = setup.bias === "LONG" ? 1 : -1;
  const minPrice = market === "IDX" ? 1 : 10 ** -decimals;
  const eps = 1e-9;
  let v = fix(roundToTick(Math.max(rawPrice, minPrice), market, decimals, "nearest"), market, decimals);

  // Batas bawah/atas harga (dalam arah naik biasa) dari tetangga urutan.
  const idx = LEVEL_ORDER.indexOf(field);
  const before = idx > 0 ? setup[LEVEL_ORDER[idx - 1]] : null; // level yang harus "di belakang" (searah -dir)
  const after = idx < LEVEL_ORDER.length - 1 ? setup[LEVEL_ORDER[idx + 1]] : null; // level yang harus "di depan" (searah +dir)
  const above = (p: number) => fix(p + tickStep(p, 1, market, decimals), market, decimals);
  const below = (p: number) => fix(p - tickStep(p, -1, market, decimals), market, decimals);
  let lo = minPrice;
  let hi = Number.POSITIVE_INFINITY;
  if (dir === 1) {
    if (before !== null) lo = Math.max(lo, above(before));
    if (after !== null) hi = Math.min(hi, below(after));
  } else {
    if (before !== null) hi = Math.min(hi, below(before));
    if (after !== null) lo = Math.max(lo, above(after));
  }
  if (lo > hi + eps) return setup; // tetangga terlalu rapat: tidak bisa digeser tanpa membalik urutan
  if (v < lo - eps) v = lo;
  if (v > hi + eps) v = hi;
  if (v === setup[field]) return setup;
  const levels = { entry: setup.entry, stopLoss: setup.stopLoss, target1: setup.target1, target2: setup.target2, [field]: v };
  return { ...setup, ...levels, ...setupMetrics(levels) };
}
