"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { APP_CONFIG } from "@/config/app.config";
import { DEFAULT_FAVORITES } from "@/data/mockMarketData";
import { makeLocalUser, validateProfile, type AuthUser, type ProfileError } from "@/lib/auth/profile";
import { useTerminalStore } from "./useTerminalStore";

interface AuthState {
  user: AuthUser | null;
  /** Watchlist favorit per akun (disimpan di localStorage perangkat ini). */
  favoritesByUser: Record<string, string[]>;
  /** Favorit tamu yang disimpan saat masuk, dipulihkan saat keluar. */
  guestFavorites: string[] | null;

  /** Masuk dengan profil lokal. Mengembalikan jenis error validasi atau null bila berhasil. */
  signInLocal: (name: string, email: string) => ProfileError | null;
  signOut: () => void;
}

/**
 * Sesi profil lokal. Saat masuk, favorit di watchlist diganti dengan favorit akun tersebut
 * (akun baru mewarisi favorit tamu). Perubahan favorit selama masuk otomatis disimpan ke akun.
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      favoritesByUser: {},
      guestFavorites: null,

      signInLocal: (name, email) => {
        const err = validateProfile(name, email);
        if (err) return err;
        const s = get();
        const current = useTerminalStore.getState().favorites;
        // Simpan favorit akun yang sedang aktif (bila berganti akun tanpa keluar).
        const byUser = s.user ? { ...s.favoritesByUser, [s.user.id]: current } : { ...s.favoritesByUser };
        const guest = s.user ? s.guestFavorites : current;
        const user = makeLocalUser(name, email, Date.now());
        const favorites = byUser[user.id] ?? current;
        byUser[user.id] = favorites;
        set({ user, favoritesByUser: byUser, guestFavorites: guest });
        useTerminalStore.setState({ favorites });
        return null;
      },

      signOut: () => {
        const s = get();
        if (!s.user) return;
        const current = useTerminalStore.getState().favorites;
        set({ user: null, favoritesByUser: { ...s.favoritesByUser, [s.user.id]: current }, guestFavorites: null });
        useTerminalStore.setState({ favorites: s.guestFavorites ?? DEFAULT_FAVORITES });
      },
    }),
    {
      name: APP_CONFIG.storageKeys.auth,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    },
  ),
);

// Sinkronkan perubahan favorit ke akun yang sedang masuk.
useTerminalStore.subscribe((state, prev) => {
  if (state.favorites === prev.favorites) return;
  const { user, favoritesByUser } = useAuthStore.getState();
  if (!user || favoritesByUser[user.id] === state.favorites) return;
  useAuthStore.setState({ favoritesByUser: { ...favoritesByUser, [user.id]: state.favorites } });
});
