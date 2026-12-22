/**
 * Engine indikator teknikal — pure TypeScript, tanpa dependency.
 *
 * Semua fungsi mengembalikan array sepanjang input; titik pemanasan (warm-up) bernilai `null`.
 * Input harga dianggap sudah terurut menurut waktu (lama → baru).
 */
import type { OhlcBar } from "@/data/types";

export type Series = (number | null)[];

const closesOf = (bars: readonly OhlcBar[]) => bars.map((b) => b.close);

function assertPeriod(period: number) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError(`period harus bilangan bulat ≥ 1 (diberi ${period})`);
}

/* ------------------------------------------------------------------ */
/* Moving averages                                                     */
/* ------------------------------------------------------------------ */

/** Simple Moving Average. */
export function sma(values: readonly number[], period: number): Series {
  assertPeriod(period);
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/**
 * Exponential Moving Average. Dibuka dengan SMA `period` nilai pertama, lalu α = 2 / (period + 1).
 * Nilai `null` di input dilewati (berguna untuk EMA dari seri yang punya warm-up, mis. MACD signal).
 */
export function ema(values: readonly (number | null)[], period: number): Series {
  assertPeriod(period);
  const out: Series = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let seedSum = 0;
  let seedCount = 0;
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (prev === null) {
      seedSum += v;
      seedCount++;
      if (seedCount === period) {
        prev = seedSum / period;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Bands                                                               */
/* ------------------------------------------------------------------ */

export interface Bands {
  upper: Series;
  middle: Series;
  lower: Series;
}

/** Bollinger Bands: SMA ± mult × standar deviasi populasi. */
export function bollinger(values: readonly number[], period = 20, mult = 2): Bands {
  const middle = sma(values, period);
  const upper: Series = new Array(values.length).fill(null);
  const lower: Series = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const mean = middle[i] as number;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += (values[j] - mean) ** 2;
    const sd = Math.sqrt(sq / period);
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { upper, middle, lower };
}

/** True Range per bar (bar pertama = high − low). */
export function trueRange(bars: readonly OhlcBar[]): number[] {
  return bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const pc = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
}

/** Average True Range dengan smoothing Wilder (RMA). */
export function atr(bars: readonly OhlcBar[], period = 14): Series {
  assertPeriod(period);
  const tr = trueRange(bars);
  const out: Series = new Array(bars.length).fill(null);
  if (bars.length < period) return out;
  let prev = tr.slice(0, period).reduce((s, v) => s + v, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < bars.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

/** ATR Bands (gaya Keltner): EMA(basis) ± mult × ATR(atrPeriod). */
export function atrBands(bars: readonly OhlcBar[], basisPeriod = 20, atrPeriod = 14, mult = 2): Bands {
  const middle = ema(closesOf(bars), basisPeriod);
  const a = atr(bars, atrPeriod);
  const upper = middle.map((m, i) => (m === null || a[i] === null ? null : m + mult * (a[i] as number)));
  const lower = middle.map((m, i) => (m === null || a[i] === null ? null : m - mult * (a[i] as number)));
  return { upper, middle, lower };
}

/* ------------------------------------------------------------------ */
/* VWAP                                                                */
/* ------------------------------------------------------------------ */

export interface VwapOptions {
  /** Reset akumulasi tiap hari kalender (UTC + offset). Default: tidak reset (anchored ke bar pertama). */
  resetDaily?: boolean;
  /** Offset zona waktu sesi dalam detik (mis. 25200 untuk WIB). */
  utcOffsetSeconds?: number;
}

/** Volume Weighted Average Price dengan harga tipikal (H+L+C)/3. `null` selama volume kumulatif 0. */
export function vwap(bars: readonly OhlcBar[], opts: VwapOptions = {}): Series {
  const off = opts.utcOffsetSeconds ?? 0;
  let pv = 0;
  let vol = 0;
  let day: number | null = null;
  return bars.map((b) => {
    if (opts.resetDaily) {
      const d = Math.floor((b.time + off) / 86_400);
      if (d !== day) {
        day = d;
        pv = 0;
        vol = 0;
      }
    }
    const tp = (b.high + b.low + b.close) / 3;
    pv += tp * b.volume;
    vol += b.volume;
    return vol > 0 ? pv / vol : null;
  });
}

/* ------------------------------------------------------------------ */
/* Oscillators                                                         */
/* ------------------------------------------------------------------ */

/**
 * RSI (Wilder). Pasar datar (tanpa naik/turun) = 50; hanya naik = 100; hanya turun = 0.
 * Nilai pertama muncul di indeks `period`.
 */
export function rsi(values: readonly number[], period = 14): Series {
  assertPeriod(period);
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  const value = () => (avgGain === 0 && avgLoss === 0 ? 50 : avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  out[period] = value();
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = value();
  }
  return out;
}

export interface MacdResult {
  macd: Series;
  signal: Series;
  histogram: Series;
}

/** MACD: EMA(fast) − EMA(slow); signal = EMA(signalPeriod) dari garis MACD; histogram = MACD − signal. */
export function macd(values: readonly number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  if (fast >= slow) throw new RangeError("periode fast harus lebih kecil dari slow");
  const ef = ema(values, fast);
  const es = ema(values, slow);
  const line: Series = values.map((_, i) => (ef[i] === null || es[i] === null ? null : (ef[i] as number) - (es[i] as number)));
  const signal = ema(line, signalPeriod);
  const histogram = line.map((m, i) => (m === null || signal[i] === null ? null : m - (signal[i] as number)));
  return { macd: line, signal, histogram };
}

export interface DssResult {
  dss: Series;
  signal: Series;
}

/** Stochastic 0–100 dari seri `value` terhadap rentang `hi..lo` selama `period` bar (rentang datar = 50). */
function stochasticOf(value: readonly (number | null)[], hi: readonly (number | null)[], lo: readonly (number | null)[], period: number): Series {
  const out: Series = new Array(value.length).fill(null);
  for (let i = period - 1; i < value.length; i++) {
    const v = value[i];
    if (v === null) continue;
    let hh = -Infinity;
    let ll = Infinity;
    let ok = true;
    for (let k = i - period + 1; k <= i; k++) {
      const h = hi[k];
      const l = lo[k];
      if (h === null || l === null) {
        ok = false;
        break;
      }
      if (h > hh) hh = h;
      if (l < ll) ll = l;
    }
    if (!ok) continue;
    out[i] = hh === ll ? 50 : ((v - ll) / (hh - ll)) * 100;
  }
  return out;
}

/**
 * Double Smoothed Stochastic (Walter Bressert). Langkah 1: stochastic high/low/close `stochPeriod`, dihaluskan
 * EMA `smoothPeriod` (MIT). Langkah 2: stochastic dari MIT selama `stochPeriod`, dihaluskan EMA `smoothPeriod` (DSS).
 * Signal = EMA `signalPeriod` dari DSS. Nilai 0–100; hanya memakai data s.d. bar `i`.
 */
export function dssBressert(bars: readonly OhlcBar[], stochPeriod = 13, smoothPeriod = 8, signalPeriod = 3): DssResult {
  assertPeriod(stochPeriod);
  assertPeriod(smoothPeriod);
  assertPeriod(signalPeriod);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const raw = stochasticOf(closesOf(bars), highs, lows, stochPeriod);
  const mit = ema(raw, smoothPeriod);
  const raw2 = stochasticOf(mit, mit, mit, stochPeriod);
  const dss = ema(raw2, smoothPeriod);
  const signal = ema(dss, signalPeriod);
  return { dss, signal };
}

/* ------------------------------------------------------------------ */
/* Helper untuk chart                                                  */
/* ------------------------------------------------------------------ */

export interface LinePoint {
  time: number;
  value: number;
}

/** Pasangkan seri indikator dengan waktu bar, buang titik `null`. */
export function toLinePoints(bars: readonly OhlcBar[], series: Series): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = series[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) out.push({ time: bars[i].time, value: v });
  }
  return out;
}

export { closesOf };
