"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { TopHeader } from "@/components/header/TopHeader";
import { MarketsView } from "@/components/markets/MarketsView";
import { CommandPalette } from "@/components/modals/CommandPalette";
import { SignInModal } from "@/components/modals/SignInModal";
import { AiAnalystModal } from "@/components/modals/AiAnalystModal";
import { RightSidebar } from "@/components/sidebar/RightSidebar";
import { SidebarRail } from "@/components/sidebar/SidebarRail";
import { SuperchartView } from "@/components/superchart/SuperchartView";
import { resolveAssetMeta } from "@/lib/market/symbols";
import { assetKey, type Asset, type MarketCode } from "@/data/mockMarketData";
import { useAsset } from "@/hooks/useMarketData";
import { useMarketPolling } from "@/hooks/useMarketPolling";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useTerminalRoute } from "@/hooks/useTerminalRoute";
import { superchartHref } from "@/lib/routing";
import { useTerminalStore, type ThemeMode } from "@/store/useTerminalStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useJournalStore } from "@/store/useJournalStore";
import { useSizerStore } from "@/store/useSizerStore";
import { useSoundStore } from "@/store/useSoundStore";
import { useChartStore } from "@/store/useChartStore";
import { useDrawingStore } from "@/store/useDrawingStore";

export function TerminalShell() {
  const searchParams = useSearchParams();
  const { route, activeKey, goHome, goMarkets, goSuperchart, selectAsset, setInterval, replace } = useTerminalRoute();
  const setActive = useTerminalStore((s) => s.setActive);
  const rememberAsset = useTerminalStore((s) => s.rememberAsset);
  const setSidebarOpen = useTerminalStore((s) => s.setSidebarOpen);
  const openSearch = useTerminalStore((s) => s.openSearch);

  useGlobalShortcuts();
  useMarketPolling("ALL");

  // Hidrasi state tersimpan (favorit, sidebar) & sinkronkan tema dari <html>.
  useEffect(() => {
    void useTerminalStore.persist.rehydrate();
    void useChartStore.persist.rehydrate();
    void useDrawingStore.persist.rehydrate();
    void useAuthStore.persist.rehydrate();
    void useJournalStore.persist.rehydrate();
    void useSizerStore.persist.rehydrate();
    void useSoundStore.persist.rehydrate();
    const theme: ThemeMode = document.documentElement.classList.contains("dark") ? "dark" : "light";
    useTerminalStore.setState({ theme });
  }, []);

  // URL → store: deep link `m` & `s` menentukan simbol aktif.
  // Ticker di luar registry (deep link) divalidasi formatnya lalu disimpan sebagai aset dinamis.
  useEffect(() => {
    const meta = resolveAssetMeta(route.market, route.symbol);
    if (!meta) return;
    const key = assetKey(meta.market, meta.symbol);
    if (meta.dynamic && !useTerminalStore.getState().dynamicAssets[key]) rememberAsset(meta);
    setActive(key);
  }, [route.market, route.symbol, setActive, rememberAsset]);

  // Lengkapi URL Superchart yang belum punya m/s/iv.
  useEffect(() => {
    if (route.view !== "superchart") return;
    if (searchParams.get("m") && searchParams.get("s") && searchParams.get("iv")) return;
    const [m, s] = activeKey.split(":") as [MarketCode, string];
    replace(superchartHref(route.market ?? m, route.symbol ?? s, route.interval), true);
  }, [route, searchParams, activeKey, replace]);

  // Saham di luar registry (mis. dari EOD screener / Sympathy) diingat dulu agar panel detail & chart mengenalinya.
  const handleSelect = (asset: Asset) => {
    if (asset.dynamic) rememberAsset(asset);
    selectAsset(asset);
  };
  const handleOpenChart = (a: Asset) => {
    if (a.dynamic) rememberAsset(a);
    goSuperchart({ market: a.market, symbol: a.symbol });
  };

  // Pilihan dari Command Palette langsung dibuka di Supercharts.
  const handleSearchSelect = (asset: Asset) => {
    goSuperchart({ market: asset.market, symbol: asset.symbol });
    setSidebarOpen(true);
  };

  const chartSymbol = route.symbol ?? activeKey.split(":")[1];
  const chartKey = route.market && route.symbol ? `${route.market}:${route.symbol}` : activeKey;
  const chartAsset = useAsset(chartKey);

  return (
    <div className="flex h-dvh flex-col bg-bg text-fg">
      <TopHeader route={route} onHome={goHome} onMarkets={goMarkets} onSuperchart={() => goSuperchart()} />

      <div className="relative flex min-h-0 flex-1">
        <main className="scrollbar-thin min-w-0 flex-1 overflow-y-auto">
          {route.view === "superchart" ? (
            <SuperchartView
              market={(chartKey.split(":")[0] as MarketCode) ?? "IDX"}
              symbol={chartSymbol}
              asset={chartAsset}
              interval={route.interval}
              onIntervalChange={setInterval}
              onOpenSearch={() => openSearch("navigate")}
            />
          ) : (
            <MarketsView
              scope={route.scope}
              activeKey={activeKey}
              onScopeChange={goMarkets}
              onSelect={handleSelect}
              onOpenChart={handleOpenChart}
              onOpenSuperchart={() => goSuperchart()}
            />
          )}
        </main>

        <RightSidebar onSelect={handleSelect} onOpenChart={handleOpenChart} />
        <SidebarRail />
      </div>

      <CommandPalette onSelect={handleSearchSelect} />
      <SignInModal />
      <AiAnalystModal />
    </div>
  );
}
