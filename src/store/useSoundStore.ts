"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { playSound, type SoundEvent } from "@/lib/audio/soundFx";

export const SOUND_VOLUME_MIN = 0.1;
export const SOUND_VOLUME_MAX = 1;
export const DEFAULT_SOUND_VOLUME = 0.35;

/** Volume dijepit ke 0,1–1,0 dan dibulatkan 2 desimal. */
export const clampSoundVolume = (v: number) =>
  Number.isFinite(v) ? Math.round(Math.min(SOUND_VOLUME_MAX, Math.max(SOUND_VOLUME_MIN, v)) * 100) / 100 : DEFAULT_SOUND_VOLUME;

interface SoundState {
  enabled: boolean;
  volume: number;
  toggleEnabled: () => void;
  setEnabled: (on: boolean) => void;
  setVolume: (v: number) => void;
}

export const useSoundStore = create<SoundState>()(
  persist(
    (set) => ({
      enabled: true,
      volume: DEFAULT_SOUND_VOLUME,
      toggleEnabled: () => set((s) => ({ enabled: !s.enabled })),
      setEnabled: (enabled) => set({ enabled }),
      setVolume: (v) => set({ volume: clampSoundVolume(v) }),
    }),
    {
      name: "terminal-pasar:sound",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ enabled: s.enabled, volume: s.volume }),
    },
  ),
);

/** Mainkan efek suara memakai pengaturan tersimpan saat ini (aman dipanggil di mana saja). */
export function triggerSound(event: SoundEvent): boolean {
  const { enabled, volume } = useSoundStore.getState();
  return playSound(event, { enabled, volume });
}
