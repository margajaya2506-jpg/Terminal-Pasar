export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function mean(xs: readonly number[]) {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

export function median(xs: readonly number[]) {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Simpangan baku sampel (n − 1). */
export function stdev(xs: readonly number[]) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Nilai non-null terakhir dari seri indikator. */
export function lastValue(series: readonly (number | null)[], offset = 0): number | null {
  const v = series[series.length - 1 - offset];
  return v === undefined ? null : v;
}

export const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
