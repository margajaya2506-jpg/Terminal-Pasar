"use client";

import { useMemo } from "react";
import { ASSET_REGISTRY, REGISTRY_MAP, assetKey } from "@/data/assetRegistry";
import type { Asset, MarketCode } from "@/data/types";
import { mergeAsset } from "@/lib/market/mergeAsset";
import { useMarketStore } from "@/store/useMarketStore";

/** Satu aset (metadata + quote live/fallback). */
export function useAsset(key: string): Asset | undefined {
  const quote = useMarketStore((s) => s.quotesByKey[key]);
  const meta = REGISTRY_MAP[key];
  return useMemo(() => (meta ? mergeAsset(meta, quote) : undefined), [meta, quote]);
}

/** Semua aset di registry dengan harga terbaru. */
export function useMergedAssets(): Asset[] {
  const quotes = useMarketStore((s) => s.quotesByKey);
  return useMemo(() => ASSET_REGISTRY.map((m) => mergeAsset(m, quotes[assetKey(m.market, m.symbol)])), [quotes]);
}

export function useAssetMap(): Record<string, Asset> {
  const assets = useMergedAssets();
  return useMemo(() => Object.fromEntries(assets.map((a) => [assetKey(a.market, a.symbol), a])), [assets]);
}

export function useAssetsByMarket(markets: readonly MarketCode[] | undefined): Asset[] {
  const assets = useMergedAssets();
  const sig = (markets ?? []).join(",");
  return useMemo(() => {
    const set = new Set(sig ? sig.split(",") : []);
    return assets.filter((a) => set.has(a.market));
  }, [assets, sig]);
}
