"use client";

import { useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  assetKey,
  type Asset,
  type ChartInterval,
  type MarketCode,
  type MarketScopeId,
} from "@/data/mockMarketData";
import { marketsHref, parseRoute, superchartHref, HOME_HREF } from "@/lib/routing";
import { useTerminalStore } from "@/store/useTerminalStore";

/**
 * Satu-satunya pintu untuk membaca & mengubah URL query.
 * Navigasi memakai router Next.js (soft navigation, tanpa reload penuh).
 */
export function useTerminalRoute() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const route = useMemo(
    () => parseRoute(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const activeKey = useTerminalStore((s) => s.activeKey);
  const setActive = useTerminalStore((s) => s.setActive);

  const activeSel = useMemo(() => {
    const [market, symbol] = activeKey.split(":") as [MarketCode, string];
    return { market, symbol };
  }, [activeKey]);

  const push = useCallback(
    (href: string, replace = false) => {
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [router],
  );

  /** Pindah scope Markets; simbol di URL dipertahankan bila ada. */
  const goMarkets = useCallback(
    (scope: MarketScopeId) => {
      const sel = route.market && route.symbol ? { market: route.market, symbol: route.symbol } : null;
      push(marketsHref(scope, sel));
    },
    [push, route.market, route.symbol],
  );

  const goHome = useCallback(() => push(HOME_HREF), [push]);

  /** Buka Superchart. Tanpa argumen: pakai simbol aktif. */
  const goSuperchart = useCallback(
    (target?: { market: MarketCode; symbol: string }, interval?: ChartInterval) => {
      const sel = target ?? activeSel;
      if (target) setActive(assetKey(target.market, target.symbol));
      push(superchartHref(sel.market, sel.symbol, interval ?? route.interval));
    },
    [activeSel, push, route.interval, setActive],
  );

  /** Pilih simbol (watchlist, search, tabel) dan sinkronkan ke URL. */
  const selectAsset = useCallback(
    (asset: Pick<Asset, "market" | "symbol">) => {
      setActive(assetKey(asset.market, asset.symbol));
      if (route.view === "superchart") {
        push(superchartHref(asset.market, asset.symbol, route.interval));
      } else {
        push(marketsHref(route.scope, { market: asset.market, symbol: asset.symbol }), true);
      }
    },
    [push, route.interval, route.scope, route.view, setActive],
  );

  const setInterval = useCallback(
    (iv: ChartInterval) => {
      const market = route.market ?? activeSel.market;
      const symbol = route.symbol ?? activeSel.symbol;
      push(superchartHref(market, symbol, iv), true);
    },
    [activeSel, push, route.market, route.symbol],
  );

  return { route, activeKey, goMarkets, goHome, goSuperchart, selectAsset, setInterval, replace: push };
}
