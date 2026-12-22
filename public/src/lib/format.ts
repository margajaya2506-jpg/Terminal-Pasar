import type { Asset } from "@/data/mockMarketData";

const numberFormatters = new Map<number, Intl.NumberFormat>();

function nf(decimals: number) {
  let f = numberFormatters.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numberFormatters.set(decimals, f);
  }
  return f;
}

export function formatNumber(value: number, decimals = 2) {
  return nf(decimals).format(value);
}

export function formatPrice(asset: Pick<Asset, "decimals">, value: number) {
  return formatNumber(value, asset.decimals);
}

export function formatChange(asset: Pick<Asset, "decimals">, value: number) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(value), asset.decimals)}`;
}

export function formatPct(value: number, decimals = 2) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(value), decimals)}%`;
}

export function formatPercentFromRatio(ratio: number, decimals = 1) {
  return `${formatNumber(ratio * 100, decimals)}%`;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

export function formatCompact(value: number) {
  return value === 0 ? "—" : compact.format(value);
}

/** Kelas warna untuk nilai naik/turun. */
export function trendClass(value: number) {
  if (value > 0) return "text-up";
  if (value < 0) return "text-down";
  return "text-muted";
}
