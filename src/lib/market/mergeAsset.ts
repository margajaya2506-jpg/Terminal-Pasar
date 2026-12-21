import { FALLBACK_QUOTES, assetKey } from "@/data/assetRegistry";
import type { Asset, AssetMeta, LiveQuote } from "@/data/types";

/** Gabungkan metadata statis + quote terbaru menjadi `Asset` siap tampil. */
export function mergeAsset(meta: AssetMeta, quote?: LiveQuote): Asset {
  const q = quote ?? FALLBACK_QUOTES[assetKey(meta.market, meta.symbol)];
  return {
    ...meta,
    last: q.last,
    change: q.change,
    changePct: q.changePct,
    volume: q.volume,
    quoteSource: q.source,
    asOf: q.asOf,
  };
}
