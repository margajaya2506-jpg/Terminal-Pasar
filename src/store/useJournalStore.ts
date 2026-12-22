"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { JournalEntry } from "@/lib/journal/types";

/** Batas entri yang disimpan di localStorage. */
export const MAX_JOURNAL_ENTRIES = 2_000;

interface JournalState {
  entries: JournalEntry[];
  add: (entry: Omit<JournalEntry, "id"> & { id?: string }) => JournalEntry;
  /** Tambah banyak sekaligus; entri dengan `sourceRef` yang sudah ada dilewati. Mengembalikan jumlah yang benar-benar masuk. */
  addMany: (entries: Array<Omit<JournalEntry, "id">>) => number;
  update: (id: string, patch: Partial<Omit<JournalEntry, "id">>) => void;
  remove: (id: string) => void;
  clear: () => void;
}

let seq = 0;
export const newJournalId = () => `j_${Date.now().toString(36)}_${(seq++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const useJournalStore = create<JournalState>()(
  persist(
    (set, get) => ({
      entries: [],
      add: (entry) => {
        const e: JournalEntry = { ...entry, id: entry.id ?? newJournalId() };
        set((s) => ({ entries: [e, ...s.entries].slice(0, MAX_JOURNAL_ENTRIES) }));
        return e;
      },
      addMany: (list) => {
        const refs = new Set(get().entries.map((e) => e.sourceRef).filter(Boolean));
        const fresh = list.filter((e) => !e.sourceRef || !refs.has(e.sourceRef)).map((e) => ({ ...e, id: newJournalId() }));
        if (fresh.length) set((s) => ({ entries: [...fresh.reverse(), ...s.entries].slice(0, MAX_JOURNAL_ENTRIES) }));
        return fresh.length;
      },
      update: (id, patch) => set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
      clear: () => set({ entries: [] }),
    }),
    {
      name: "terminal-pasar-journal",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ entries: s.entries }),
    },
  ),
);
