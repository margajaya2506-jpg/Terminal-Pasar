"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { APP_CONFIG } from "@/config/app.config";
import { DEFAULT_FAVORITES, assetKey, type MarketCode, type WatchlistTab } from "@/data/mockMarketData";

export type ThemeMode = "dark" | "light";
export type SearchMode = "navigate" | "addToWatchlist";

interface TerminalState {
  /** Kunci aset aktif, format `MARKET:SYMBOL`. */
  activeKey: string;
  favorites: string[];
  sidebarOpen: boolean;
  collapsedGroups: Record<string, boolean>;
  /** Tab filter cepat watchlist; `null` = semua. */
  watchlistTab: WatchlistTab | null;
  searchOpen: boolean;
  searchMode: SearchMode;
  signInOpen: boolean;
  theme: ThemeMode;

  setActive: (key: string) => void;
  toggleFavorite: (key: string) => void;
  addFavorite: (key: string) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  toggleGroup: (groupId: string) => void;
  setWatchlistTab: (tab: WatchlistTab | null) => void;
  /** Buka sidebar dan langsung tampilkan tab ★ Fav. */
  showFavorites: () => void;
  openSearch: (mode?: SearchMode) => void;
  closeSearch: () => void;
  setSignInOpen: (open: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const DEFAULT_KEY = assetKey(
  APP_CONFIG.defaultSymbol.market as MarketCode,
  APP_CONFIG.defaultSymbol.symbol,
);

function applyTheme(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
  try {
    localStorage.setItem(APP_CONFIG.storageKeys.theme, theme);
  } catch {
    /* localStorage tidak tersedia */
  }
}

export const useTerminalStore = create<TerminalState>()(
  persist(
    (set, get) => ({
      activeKey: DEFAULT_KEY,
      favorites: DEFAULT_FAVORITES,
      sidebarOpen: true,
      collapsedGroups: {},
      watchlistTab: null,
      searchOpen: false,
      searchMode: "navigate",
      signInOpen: false,
      theme: "dark",

      setActive: (key) => set({ activeKey: key }),
      toggleFavorite: (key) =>
        set((s) => ({
          favorites: s.favorites.includes(key)
            ? s.favorites.filter((k) => k !== key)
            : [...s.favorites, key],
        })),
      addFavorite: (key) =>
        set((s) => (s.favorites.includes(key) ? s : { favorites: [...s.favorites, key] })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      toggleGroup: (groupId) =>
        set((s) => ({
          collapsedGroups: { ...s.collapsedGroups, [groupId]: !s.collapsedGroups[groupId] },
        })),
      setWatchlistTab: (tab) => set({ watchlistTab: tab }),
      showFavorites: () => set({ sidebarOpen: true, watchlistTab: "fav" }),
      openSearch: (mode = "navigate") => set({ searchOpen: true, searchMode: mode }),
      closeSearch: () => set({ searchOpen: false }),
      setSignInOpen: (open) => set({ signInOpen: open }),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),
    }),
    {
      name: APP_CONFIG.storageKeys.state,
      storage: createJSONStorage(() => localStorage),
      // Dihidrasi manual setelah mount supaya tidak ada mismatch SSR.
      skipHydration: true,
      partialize: (s) => ({
        favorites: s.favorites,
        sidebarOpen: s.sidebarOpen,
        collapsedGroups: s.collapsedGroups,
      }),
    },
  ),
);
