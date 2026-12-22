"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  addDrawing,
  clearDrawings,
  emptyDoc,
  redo as redoDoc,
  removeDrawing,
  undo as undoDoc,
  updateDrawing,
  type DrawingDoc,
} from "@/lib/drawing/history";
import type { Drawing, DrawingTool } from "@/lib/drawing/types";

export const DRAWINGS_STORAGE_KEY = "terminal-pasar:drawings";

interface DrawingState {
  /** Gambar per simbol, kunci `MARKET:SYMBOL`. */
  docs: Record<string, DrawingDoc>;
  tool: DrawingTool;
  magnet: boolean;
  stayInDrawingMode: boolean;
  locked: boolean;
  hidden: boolean;
  selectedId: string | null;

  setTool: (tool: DrawingTool) => void;
  toggleMagnet: () => void;
  toggleStay: () => void;
  toggleLock: () => void;
  toggleHidden: () => void;
  select: (id: string | null) => void;

  add: (key: string, drawing: Drawing) => void;
  remove: (key: string, id: string) => void;
  update: (key: string, id: string, patch: Partial<Omit<Drawing, "id">>) => void;
  clear: (key: string) => void;
  undo: (key: string) => void;
  redo: (key: string) => void;
}

const docOf = (docs: Record<string, DrawingDoc>, key: string) => docs[key] ?? emptyDoc();

export const useDrawingStore = create<DrawingState>()(
  persist(
    (set, get) => {
      const mutate = (key: string, fn: (doc: DrawingDoc) => DrawingDoc) => {
        const doc = docOf(get().docs, key);
        const next = fn(doc);
        if (next !== doc) set((s) => ({ docs: { ...s.docs, [key]: next } }));
      };
      return {
        docs: {},
        tool: "cursor",
        magnet: false,
        stayInDrawingMode: false,
        locked: false,
        hidden: false,
        selectedId: null,

        setTool: (tool) => set({ tool, selectedId: null }),
        toggleMagnet: () => set((s) => ({ magnet: !s.magnet })),
        toggleStay: () => set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
        toggleLock: () => set((s) => ({ locked: !s.locked, selectedId: null })),
        toggleHidden: () => set((s) => ({ hidden: !s.hidden, selectedId: null })),
        select: (id) => set({ selectedId: id }),

        add: (key, drawing) => {
          if (get().locked) return;
          mutate(key, (d) => addDrawing(d, drawing));
          if (!get().stayInDrawingMode) set({ tool: "cursor" });
        },
        remove: (key, id) => {
          if (get().locked) return;
          mutate(key, (d) => removeDrawing(d, id));
          if (get().selectedId === id) set({ selectedId: null });
        },
        update: (key, id, patch) => {
          if (get().locked) return;
          mutate(key, (d) => updateDrawing(d, id, patch));
        },
        clear: (key) => {
          if (get().locked) return;
          mutate(key, clearDrawings);
          set({ selectedId: null });
        },
        undo: (key) => {
          if (get().locked) return;
          mutate(key, undoDoc);
          set({ selectedId: null });
        },
        redo: (key) => {
          if (get().locked) return;
          mutate(key, redoDoc);
          set({ selectedId: null });
        },
      };
    },
    {
      name: DRAWINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      // Hanya gambar & preferensi yang disimpan; riwayat undo/redo tidak.
      partialize: (s) => ({
        docs: Object.fromEntries(
          Object.entries(s.docs)
            .filter(([, d]) => d.drawings.length > 0)
            .map(([k, d]) => [k, { drawings: d.drawings }]),
        ),
        magnet: s.magnet,
        stayInDrawingMode: s.stayInDrawingMode,
        locked: s.locked,
        hidden: s.hidden,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<DrawingState> & { docs?: Record<string, { drawings?: Drawing[] }> };
        const docs: Record<string, DrawingDoc> = {};
        for (const [k, d] of Object.entries(p.docs ?? {})) docs[k] = emptyDoc(Array.isArray(d?.drawings) ? d.drawings : []);
        return {
          ...current,
          docs,
          magnet: p.magnet ?? current.magnet,
          stayInDrawingMode: p.stayInDrawingMode ?? current.stayInDrawingMode,
          locked: p.locked ?? current.locked,
          hidden: p.hidden ?? current.hidden,
        };
      },
    },
  ),
);

let seq = 0;
export function newDrawingId() {
  seq += 1;
  return `d${Date.now().toString(36)}${seq.toString(36)}`;
}
