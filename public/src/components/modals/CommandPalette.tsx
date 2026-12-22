"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Loader2, Search, Star } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { Kbd } from "@/components/ui/Kbd";
import { useAssetMap } from "@/hooks/useMarketData";
import { mergeAsset } from "@/lib/market/mergeAsset";
import type { SearchResponse, SearchResult } from "@/lib/market/searchService";
import { useMarketStore } from "@/store/useMarketStore";
import {
  MARKET_META,
  SEARCH_CATEGORIES,
  assetKey,
  type Asset,
  type SearchCategoryId,
} from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatPct, formatPrice, trendClass } from "@/lib/format";
import { useTerminalStore } from "@/store/useTerminalStore";

interface CommandPaletteProps {
  onSelect: (asset: Asset) => void;
}

/** Jeda ketik sebelum memanggil /api/market/search. */
export const SEARCH_DEBOUNCE_MS = 300;
export const MIN_REMOTE_QUERY = 2;

/** Gabung hasil lokal (instan) + hasil server tanpa duplikat `MARKET:SYMBOL`; lokal selalu di atas. */
export function mergeSearchResults(local: Asset[], remote: Asset[]): Asset[] {
  const seen = new Set(local.map((a) => assetKey(a.market, a.symbol)));
  return [...local, ...remote.filter((a) => !seen.has(assetKey(a.market, a.symbol)))];
}

export function searchAssets(all: Asset[], query: string, category: SearchCategoryId) {
  const markets = SEARCH_CATEGORIES.find((c) => c.id === category)?.markets ?? [];
  const q = query.trim().toUpperCase();
  const pool = all.filter((a) => markets.includes(a.market));
  if (!q) return pool;
  return pool
    .map((a) => {
      const sym = a.symbol.toUpperCase();
      const name = a.name.toUpperCase();
      let rank = -1;
      if (sym === q) rank = 0;
      else if (sym.startsWith(q)) rank = 1;
      else if (sym.includes(q)) rank = 2;
      else if (name.includes(q)) rank = 3;
      else if (a.sector.toUpperCase().includes(q)) rank = 4;
      return { a, rank };
    })
    .filter((r) => r.rank >= 0)
    .sort((x, y) => x.rank - y.rank || x.a.symbol.localeCompare(y.a.symbol))
    .map((r) => r.a);
}

export function CommandPalette({ onSelect }: CommandPaletteProps) {
  const open = useTerminalStore((s) => s.searchOpen);
  const mode = useTerminalStore((s) => s.searchMode);
  const close = useTerminalStore((s) => s.closeSearch);
  const favorites = useTerminalStore((s) => s.favorites);
  const addFavorite = useTerminalStore((s) => s.addFavorite);
  const rememberAsset = useTerminalStore((s) => s.rememberAsset);
  const quotes = useMarketStore((s) => s.quotesByKey);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategoryId>("ALL");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const assetMap = useAssetMap();
  const allAssets = useMemo(() => Object.values(assetMap), [assetMap]);
  const local = useMemo(() => searchAssets(allAssets, query, category), [allAssets, query, category]);

  // Hasil live dari /api/market/search (debounce 300 ms, request lama dibatalkan).
  const [remote, setRemote] = useState<{ q: string; cat: SearchCategoryId; items: SearchResult[] } | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < MIN_REMOTE_QUERY) {
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      fetch(`/api/market/search?${new URLSearchParams({ q, category }).toString()}`, { signal: controller.signal, cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const body = (await res.json()) as SearchResponse;
          setRemote({ q, cat: category, items: Array.isArray(body.results) ? body.results : [] });
        })
        .catch(() => {
          if (!controller.signal.aborted) setRemote({ q, cat: category, items: [] });
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, category]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!remote || remote.q !== q || remote.cat !== category) return local;
    const live = remote.items.map((r) => assetMap[r.key] ?? mergeAsset(r, quotes[r.key]));
    return mergeSearchResults(local, live);
  }, [local, remote, query, category, assetMap, quotes]);

  // Reset setiap kali dibuka.
  useEffect(() => {
    if (open) {
      setQuery("");
      setCategory("ALL");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => setActiveIndex(0), [query, category]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const choose = (asset: Asset | undefined) => {
    if (!asset) return;
    // Ticker di luar registry: simpan metadata singkat (ikut persist) supaya bisa dibuka & difavoritkan.
    if (asset.dynamic) rememberAsset(asset);
    if (mode === "addToWatchlist") addFavorite(assetKey(asset.market, asset.symbol));
    else onSelect(asset);
    close();
  };

  const cycleCategory = (dir: 1 | -1) => {
    const idx = SEARCH_CATEGORIES.findIndex((c) => c.id === category);
    const next = (idx + dir + SEARCH_CATEGORIES.length) % SEARCH_CATEGORIES.length;
    setCategory(SEARCH_CATEGORIES[next].id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
        break;
      case "Enter":
        e.preventDefault();
        choose(results[activeIndex]);
        break;
      case "Tab":
        e.preventDefault();
        cycleCategory(e.shiftKey ? -1 : 1);
        break;
    }
  };

  return (
    <Modal open={open} onClose={close} position="top" labelledBy="command-palette-title" className="max-w-xl">
      <h2 id="command-palette-title" className="sr-only">
        {mode === "addToWatchlist" ? "Tambah simbol ke watchlist" : "Cari simbol"}
      </h2>
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search className="h-4 w-4 shrink-0 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            mode === "addToWatchlist"
              ? "Tambah ke ★ Fav… ketik simbol atau nama"
              : "Cari ticker apa saja… (BBCA, PLTR, PEPE, ^FTSE, EURUSD)"
          }
          className="h-12 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-subtle"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-palette-list"
          aria-activedescendant={results[activeIndex] ? `cp-opt-${activeIndex}` : undefined}
          spellCheck={false}
          autoComplete="off"
        />
        <Kbd>ESC</Kbd>
      </div>

      <div className="flex items-center gap-1 border-b border-line px-3 py-2" role="tablist" aria-label="Kategori">
        {SEARCH_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            onClick={() => {
              setCategory(c.id);
              inputRef.current?.focus();
            }}
            className={cn(
              "h-6 rounded-sm px-2 text-[11px] font-medium transition-colors",
              category === c.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
            )}
          >
            {c.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 text-[10px] text-subtle" aria-live="polite">
          {searching && (
            <span className="flex items-center gap-1" data-testid="search-loading">
              <Loader2 className="h-3 w-3 animate-spin" /> mencari semua ticker…
            </span>
          )}
          <span className="num">{results.length}</span> hasil
        </span>
      </div>

      <ul id="command-palette-list" ref={listRef} role="listbox" className="scrollbar-thin max-h-[min(55vh,420px)] overflow-y-auto py-1">
        {results.length === 0 && (
          <li className="px-4 py-10 text-center text-xs text-muted">Tidak ada simbol yang cocok.</li>
        )}
        {results.map((a, i) => {
          const key = assetKey(a.market, a.symbol);
          const active = i === activeIndex;
          return (
            <li
              key={key}
              id={`cp-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={active}
              onMouseMove={() => setActiveIndex(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(a);
              }}
              className={cn(
                "mx-1 flex cursor-pointer items-center gap-3 rounded-md px-3 py-2",
                active ? "bg-hover" : "",
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="num text-[13px] font-semibold text-fg">{a.symbol}</span>
                  <Badge>{MARKET_META[a.market].badge}</Badge>
                  {a.dynamic ? (
                    <span title="Ticker di luar daftar bawaan (dari pencarian live)">
                      <Badge tone="accent">EXT</Badge>
                    </span>
                  ) : (
                    a.quoteSource !== "mock" && (
                      <span title="Harga live">
                        <Badge tone="up">LIVE</Badge>
                      </span>
                    )
                  )}
                  {favorites.includes(key) && <Star className="h-3 w-3 fill-warn text-warn" />}
                </div>
                <p className="truncate text-[11px] text-muted">
                  {a.name}
                  {a.sector ? ` · ${a.sector}` : a.dynamic ? ` · ${a.exchange}` : ""}
                </p>
              </div>
              <div className="text-right">
                <div className="num text-xs text-fg">{a.last > 0 ? formatPrice(a, a.last) : "—"}</div>
                <div className={cn("num text-[11px]", trendClass(a.changePct))}>{a.last > 0 ? formatPct(a.changePct) : ""}</div>
              </div>
              {active && <CornerDownLeft className="h-3.5 w-3.5 text-subtle" />}
            </li>
          );
        })}
      </ul>

      <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-[10px] text-subtle">
        <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> navigasi</span>
        <span className="flex items-center gap-1"><Kbd>Enter</Kbd> {mode === "addToWatchlist" ? "tambah" : "buka"}</span>
        <span className="flex items-center gap-1"><Kbd>Tab</Kbd> kategori</span>
        <span className="flex items-center gap-1"><Kbd>ESC</Kbd> tutup</span>
      </div>
    </Modal>
  );
}
