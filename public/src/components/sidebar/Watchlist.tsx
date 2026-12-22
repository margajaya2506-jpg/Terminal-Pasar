"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Search, Star } from "lucide-react";
import {
  WATCHLIST_GROUPS,
  assetKey,
  getQuantProfile,
  type Asset,
  type WatchlistTab,
} from "@/data/mockMarketData";
import { useAssetMap } from "@/hooks/useMarketData";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import { PriceCell } from "./PriceCell";
import { cn } from "@/lib/cn";
import { formatChange, formatPct, formatPrice, trendClass } from "@/lib/format";
import { useTerminalStore } from "@/store/useTerminalStore";

const TABS: { id: WatchlistTab; label: string; title: string }[] = [
  { id: "fav", label: "★ Fav", title: "Favorit" },
  { id: "q4", label: "Q4", title: "Kuartil skor kuant teratas" },
  { id: "gainers", label: "Gainers", title: "Naik hari ini" },
  { id: "losers", label: "Losers", title: "Turun hari ini" },
  { id: "trending", label: "Trending", title: "Sedang ramai" },
];

const GRID = "grid grid-cols-[minmax(0,1fr)_78px_58px_58px] items-center gap-x-1";

export function Watchlist({ onSelect }: { onSelect: (asset: Asset) => void }) {
  const [filter, setFilter] = useState("");
  const tab = useTerminalStore((s) => s.watchlistTab);
  const setTab = useTerminalStore((s) => s.setWatchlistTab);
  const assetMap = useAssetMap();
  const favorites = useTerminalStore((s) => s.favorites);
  const toggleFavorite = useTerminalStore((s) => s.toggleFavorite);
  const collapsed = useTerminalStore((s) => s.collapsedGroups);
  const toggleGroup = useTerminalStore((s) => s.toggleGroup);
  const activeKey = useTerminalStore((s) => s.activeKey);
  const openSearch = useTerminalStore((s) => s.openSearch);

  const groups = useMemo(() => {
    const q = filter.trim().toUpperCase();
    // Ticker dinamis (dari pencarian) yang difavoritkan tampil di grup sendiri.
    const custom = favorites.filter((k) => !REGISTRY_MAP[k] && assetMap[k]);
    const allGroups = custom.length ? [{ id: "custom", title: "★ SIMBOL TAMBAHAN", markets: [], assetKeys: custom }, ...WATCHLIST_GROUPS] : WATCHLIST_GROUPS;
    return allGroups.map((g) => {
      let assets = g.assetKeys.map((k) => assetMap[k]).filter(Boolean);
      if (q) assets = assets.filter((a) => a.symbol.includes(q) || a.name.toUpperCase().includes(q));
      switch (tab) {
        case "fav":
          assets = assets.filter((a) => favorites.includes(assetKey(a.market, a.symbol)));
          break;
        case "q4":
          assets = assets.filter((a) => getQuantProfile(assetKey(a.market, a.symbol))?.stats.quartile === 4);
          break;
        case "gainers":
          assets = assets.filter((a) => a.changePct > 0).sort((x, y) => y.changePct - x.changePct);
          break;
        case "losers":
          assets = assets.filter((a) => a.changePct < 0).sort((x, y) => x.changePct - y.changePct);
          break;
        case "trending":
          assets = assets.filter((a) => a.trending);
          break;
      }
      return { ...g, assets };
    }).filter((g) => g.assets.length > 0 || (!q && !tab));
  }, [filter, tab, favorites, assetMap]);

  const total = groups.reduce((n, g) => n + g.assets.length, 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1.5 px-2 pt-2">
        <div className="flex h-7 flex-1 items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2 focus-within:border-accent">
          <Search className="h-3.5 w-3.5 shrink-0 text-subtle" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter watchlist..."
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-subtle"
            aria-label="Filter watchlist"
          />
        </div>
        <button
          type="button"
          onClick={() => openSearch("addToWatchlist")}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-muted hover:bg-hover hover:text-fg"
          title="Tambah simbol ke ★ Fav"
          aria-label="Tambah simbol"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex gap-0.5 px-2 py-2" role="tablist" aria-label="Filter cepat">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            title={t.title}
            aria-selected={tab === t.id}
            onClick={() => setTab(tab === t.id ? null : t.id)}
            className={cn(
              "h-6 flex-1 rounded-sm text-[11px] font-medium transition-colors",
              tab === t.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={cn(GRID, "border-y border-line px-3 py-1 text-[10px] uppercase tracking-wider text-subtle")}>
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg</span>
        <span className="text-right">Chg%</span>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        {total === 0 && <p className="px-3 py-6 text-center text-[11px] text-muted">Tidak ada aset yang cocok.</p>}
        {groups.map((g) => {
          const isCollapsed = !!collapsed[g.id] && !filter && !tab;
          return (
            <div key={g.id}>
              <button
                type="button"
                onClick={() => toggleGroup(g.id)}
                aria-expanded={!isCollapsed}
                className="sticky top-0 z-[1] flex w-full items-center gap-1 border-b border-line bg-panel px-2 py-1 text-[10px] font-semibold tracking-wider text-muted hover:text-fg"
              >
                {isCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                <span>{g.title}</span>
                <span className="num ml-auto font-normal text-subtle">{g.assets.length}</span>
              </button>
              {!isCollapsed &&
                g.assets.map((a) => {
                  const key = assetKey(a.market, a.symbol);
                  const fav = favorites.includes(key);
                  const active = key === activeKey;
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelect(a)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(a);
                        }
                      }}
                      className={cn(
                        GRID,
                        "group cursor-pointer border-l-2 px-3 py-[5px] text-xs outline-none hover:bg-hover focus-visible:bg-hover",
                        active ? "border-accent bg-hover" : "border-transparent",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(key);
                          }}
                          aria-label={fav ? `Hapus ${a.symbol} dari favorit` : `Tambah ${a.symbol} ke favorit`}
                          className={cn("shrink-0", fav ? "text-warn" : "text-subtle opacity-0 group-hover:opacity-100 focus:opacity-100")}
                        >
                          <Star className={cn("h-3 w-3", fav && "fill-warn")} />
                        </button>
                        <span className="num truncate font-semibold text-fg" title={`${a.name}${a.quoteSource === "mock" ? " · data cadangan" : ""}`}>
                          {a.symbol}
                        </span>
                        {a.quoteSource === "mock" && (
                          <span className="h-1 w-1 shrink-0 rounded-full bg-subtle" title="Data cadangan (bukan live)" />
                        )}
                      </span>
                      <PriceCell assetKey={key} text={a.last > 0 ? formatPrice(a, a.last) : "—"} />
                      <span className={cn("num text-right", trendClass(a.change))}>{formatChange(a, a.change)}</span>
                      <span className={cn("num text-right", trendClass(a.changePct))}>{formatPct(a.changePct)}</span>
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
