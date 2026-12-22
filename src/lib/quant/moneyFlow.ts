/**
 * Aliran uang / smart money proxy dari OHLCV (pure TypeScript, tanpa data broker).
 * - CMF20 (Chaikin Money Flow), OBV + tren & divergensi 20 bar, VSA (Volume Spread Analysis) bar terakhir,
 *   dan rata-rata nilai transaksi harian (close × volume) 20 bar.
 * Ini proxy dari harga & volume, bukan data bandar/broker sungguhan.
 */
import type { OhlcBar } from "@/data/types";

export type MoneyFlowStatus = "AKUMULASI" | "NETRAL" | "DISTRIBUSI";
export type ObvTrend = "UP" | "FLAT" | "DOWN";
export type ObvDivergence = "BULLISH" | "BEARISH" | "NONE";
export type VsaSignal = "STOPPING_VOLUME" | "BUYING_CLIMAX" | "NO_DEMAND" | "NO_SUPPLY" | "NONE";

export const MF_WINDOW = 20;
/** Volume relatif dianggap tinggi bila ≥ 1,5× rata-rata 20 bar, tipis bila < 0,65×. */
export const VSA_HIGH_RELVOL = 1.5;
export const VSA_LOW_RELVOL = 0.65;
/** OBV naik/turun bila perubahan 20 bar ≥ 10% dari total volume 20 bar. */
export const OBV_TREND_THRESHOLD = 0.1;

export const VSA_LABEL: Record<VsaSignal, string> = {
  STOPPING_VOLUME: "Stopping Volume / Akumulasi",
  BUYING_CLIMAX: "Buying Climax / Distribusi",
  NO_DEMAND: "No Demand",
  NO_SUPPLY: "No Supply",
  NONE: "Tidak ada anomali",
};

export interface MoneyFlowSummary {
  /** 0–100; ≥ 60 akumulasi, ≤ 40 distribusi. */
  score: number;
  status: MoneyFlowStatus;
  /** −1 … +1 */
  cmf20: number;
  obvTrend: ObvTrend;
  obvDivergence: ObvDivergence;
  vsaSignal: VsaSignal;
  /** Volume bar terakhir ÷ rata-rata 20 bar sebelumnya. */
  relVol: number;
  /** Rata-rata close × volume 20 bar terakhir (mata uang aset). */
  avgDailyTurnover: number;
  /** Perubahan harga 20 bar, %. */
  priceChange20Pct: number;
  reasons: string[];
}

const r = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

/** Money Flow Multiplier: ((C − L) − (H − C)) ÷ (H − L); 0 untuk candle tanpa range. */
export function moneyFlowMultiplier(b: OhlcBar): number {
  const range = b.high - b.low;
  return range > 0 ? (b.close - b.low - (b.high - b.close)) / range : 0;
}

/** Chaikin Money Flow periode `period` di bar terakhir; `null` bila bar kurang atau volume 0. */
export function cmf(bars: readonly OhlcBar[], period = MF_WINDOW): number | null {
  if (bars.length < period) return null;
  const w = bars.slice(-period);
  const vol = w.reduce((a, b) => a + b.volume, 0);
  if (!(vol > 0)) return null;
  return w.reduce((a, b) => a + moneyFlowMultiplier(b) * b.volume, 0) / vol;
}

/** On-Balance Volume kumulatif (mulai 0). */
export function obv(bars: readonly OhlcBar[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < bars.length; i++) {
    if (i > 0) {
      if (bars[i].close > bars[i - 1].close) acc += bars[i].volume;
      else if (bars[i].close < bars[i - 1].close) acc -= bars[i].volume;
    }
    out.push(acc);
  }
  return out;
}

/** Tren OBV 20 bar: perubahan OBV dinormalisasi dengan total volume jendela. */
export function obvTrend(bars: readonly OhlcBar[], period = MF_WINDOW): ObvTrend {
  if (bars.length < period + 1) return "FLAT";
  const o = obv(bars);
  const change = o[o.length - 1] - o[o.length - 1 - period];
  const vol = bars.slice(-period).reduce((a, b) => a + b.volume, 0);
  if (!(vol > 0)) return "FLAT";
  const ratio = change / vol;
  return ratio >= OBV_TREND_THRESHOLD ? "UP" : ratio <= -OBV_TREND_THRESHOLD ? "DOWN" : "FLAT";
}

/** Bullish: harga turun/datar (≤ +1%) tapi OBV naik. Bearish: harga naik (≥ +1%) tapi OBV turun. */
export function obvDivergence(priceChangePct: number, trend: ObvTrend): ObvDivergence {
  if (trend === "UP" && priceChangePct <= 1) return "BULLISH";
  if (trend === "DOWN" && priceChangePct >= 1) return "BEARISH";
  return "NONE";
}

/** VSA bar terakhir terhadap rata-rata volume 20 bar sebelumnya. */
export function vsaSignal(bars: readonly OhlcBar[], period = MF_WINDOW): { signal: VsaSignal; relVol: number } {
  if (bars.length < period + 1) return { signal: "NONE", relVol: 0 };
  const last = bars[bars.length - 1];
  const avgVol = mean(bars.slice(-period - 1, -1).map((b) => b.volume));
  const relVol = avgVol > 0 ? last.volume / avgVol : 0;
  const range = last.high - last.low;
  const closePos = range > 0 ? (last.close - last.low) / range : 0.5;
  const upperWick = range > 0 ? (last.high - Math.max(last.open, last.close)) / range : 0;
  let signal: VsaSignal = "NONE";
  if (relVol >= VSA_HIGH_RELVOL) {
    if (closePos <= 1 / 3 || upperWick >= 0.5) signal = "BUYING_CLIMAX";
    else if (closePos >= 2 / 3) signal = "STOPPING_VOLUME";
  } else if (relVol > 0 && relVol < VSA_LOW_RELVOL) {
    // Volume tipis: bar naik = tidak ada permintaan; bar turun = tidak ada pasokan.
    if (last.close > last.open) signal = "NO_DEMAND";
    else if (last.close < last.open) signal = "NO_SUPPLY";
  }
  return { signal, relVol };
}

/** Rata-rata close × volume `period` bar terakhir. */
export function avgTurnover(bars: readonly OhlcBar[], period = MF_WINDOW): number {
  return mean(bars.slice(-period).map((b) => b.close * b.volume));
}

const pct = (v: number, d = 2) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d).replace(".", ",")}`;

/** Ringkasan aliran uang; `null` bila bar < 21 atau tidak ada volume. */
export function computeMoneyFlow(bars: readonly OhlcBar[]): MoneyFlowSummary | null {
  if (bars.length < MF_WINDOW + 1) return null;
  const c = cmf(bars);
  if (c === null) return null;
  const last = bars[bars.length - 1];
  const ref = bars[bars.length - 1 - MF_WINDOW];
  const priceChange20Pct = ref.close > 0 ? ((last.close - ref.close) / ref.close) * 100 : 0;
  const trend = obvTrend(bars);
  const div = obvDivergence(priceChange20Pct, trend);
  const vsa = vsaSignal(bars);
  const reasons: string[] = [];

  let score = 50 + Math.max(-25, Math.min(25, c * 80));
  reasons.push(`CMF20 ${pct(c, 2)}: ${c >= 0.05 ? "tekanan beli dominan" : c <= -0.05 ? "tekanan jual dominan" : "seimbang"}.`);
  if (trend === "UP") score += 10;
  if (trend === "DOWN") score -= 10;
  reasons.push(`OBV 20 bar ${trend === "UP" ? "naik" : trend === "DOWN" ? "turun" : "datar"}, harga ${pct(priceChange20Pct, 1)}%.`);
  if (div === "BULLISH") {
    score += 10;
    reasons.push("Divergensi bullish: harga turun/datar tapi OBV naik (indikasi akumulasi).");
  } else if (div === "BEARISH") {
    score -= 10;
    reasons.push("Divergensi bearish: harga naik tapi OBV turun (indikasi distribusi).");
  }
  const vsaDelta: Record<VsaSignal, number> = { STOPPING_VOLUME: 10, NO_SUPPLY: 5, NONE: 0, NO_DEMAND: -5, BUYING_CLIMAX: -10 };
  score += vsaDelta[vsa.signal];
  if (vsa.signal !== "NONE") reasons.push(`VSA: ${VSA_LABEL[vsa.signal]} (volume ${vsa.relVol.toFixed(2).replace(".", ",")}× rata-rata).`);
  score = Math.round(Math.max(0, Math.min(100, score)));
  const status: MoneyFlowStatus = score >= 60 ? "AKUMULASI" : score <= 40 ? "DISTRIBUSI" : "NETRAL";
  return {
    score,
    status,
    cmf20: r(c),
    obvTrend: trend,
    obvDivergence: div,
    vsaSignal: vsa.signal,
    relVol: r(vsa.relVol, 2),
    avgDailyTurnover: Math.round(avgTurnover(bars)),
    priceChange20Pct: r(priceChange20Pct, 2),
    reasons,
  };
}
