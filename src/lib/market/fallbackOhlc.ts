import type { ChartInterval, MarketCode, OhlcBar, OhlcRange } from "@/data/types";
import { roundPrice } from "@/data/mockMarketData";
import { INTERVAL_SECONDS, rangeSeconds } from "./intervals";
import { hashString, seededRandom } from "./random";

/** Volatilitas harian kira-kira per pasar (untuk data cadangan saja). */
const DAILY_VOL: Record<MarketCode, number> = {
  CRYPTO: 0.035,
  IDX: 0.02,
  US: 0.018,
  COMMODITIES: 0.015,
  INDEX: 0.01,
  BONDS: 0.012,
  FX: 0.005,
};

export interface FallbackOhlcInput {
  key: string;
  market: MarketCode;
  decimals: number;
  /** Harga terakhir; bar terakhir ditutup tepat di harga ini. */
  last: number;
  /** Volume harian acuan. */
  dailyVolume: number;
  interval: ChartInterval;
  range: OhlcRange;
  nowMs: number;
}

export const FALLBACK_MIN_BARS = 30;
export const FALLBACK_MAX_BARS = 500;

/**
 * Generator OHLC deterministik: input yang sama (termasuk `nowMs` yang dibulatkan ke interval)
 * selalu menghasilkan bar yang sama. Random walk dibangun mundur dari harga terakhir.
 */
export function generateFallbackOhlc(input: FallbackOhlcInput): OhlcBar[] {
  const ivSec = INTERVAL_SECONDS[input.interval];
  const n = Math.min(
    FALLBACK_MAX_BARS,
    Math.max(FALLBACK_MIN_BARS, Math.ceil(rangeSeconds(input.range, input.nowMs) / ivSec)),
  );
  const endTime = Math.floor(input.nowMs / 1000 / ivSec) * ivSec;
  const rand = seededRandom(hashString(`${input.key}|${input.interval}|${input.range}|${endTime}`));
  const vol = DAILY_VOL[input.market] * Math.sqrt(ivSec / 86_400);
  // Ikuti fraksi harga (tick size) IDX / jumlah desimal aset.
  const round = (v: number) => roundPrice(input, v);
  const gauss = () => (rand() + rand() + rand() - 1.5) * 1.41;

  const closes = new Array<number>(n);
  closes[n - 1] = input.last;
  for (let i = n - 2; i >= 0; i--) {
    const r = gauss() * vol + 0.0002;
    closes[i] = Math.max(closes[i + 1] / (1 + r), input.last * 0.05);
  }

  const barsPerDay = Math.max(1, 86_400 / ivSec);
  const baseVol = input.dailyVolume > 0 ? input.dailyVolume / barsPerDay : 0;

  return closes.map((close, i) => {
    const open = i === 0 ? close * (1 + gauss() * vol * 0.3) : closes[i - 1];
    const wick = Math.abs(gauss()) * vol * 0.5;
    return {
      time: endTime - (n - 1 - i) * ivSec,
      open: round(open),
      high: round(Math.max(open, close) * (1 + wick)),
      low: round(Math.min(open, close) * (1 - wick)),
      close: i === n - 1 ? input.last : round(close),
      volume: Math.round(baseVol * (0.5 + rand())),
    };
  });
}
