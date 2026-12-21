import type { Drawing } from "./types";

/** Dokumen gambar satu simbol + riwayat untuk Undo/Redo. */
export interface DrawingDoc {
  drawings: Drawing[];
  past: Drawing[][];
  future: Drawing[][];
}

export const MAX_HISTORY = 100;

export const emptyDoc = (drawings: Drawing[] = []): DrawingDoc => ({ drawings, past: [], future: [] });

/** Terapkan perubahan & catat snapshot lama ke riwayat (future dikosongkan). */
export function commit(doc: DrawingDoc, next: Drawing[]): DrawingDoc {
  if (next === doc.drawings) return doc;
  return { drawings: next, past: [...doc.past, doc.drawings].slice(-MAX_HISTORY), future: [] };
}

export const addDrawing = (doc: DrawingDoc, d: Drawing) => commit(doc, [...doc.drawings, d]);

export function removeDrawing(doc: DrawingDoc, id: string) {
  if (!doc.drawings.some((d) => d.id === id)) return doc;
  return commit(doc, doc.drawings.filter((d) => d.id !== id));
}

export function updateDrawing(doc: DrawingDoc, id: string, patch: Partial<Omit<Drawing, "id">>) {
  if (!doc.drawings.some((d) => d.id === id)) return doc;
  return commit(doc, doc.drawings.map((d) => (d.id === id ? { ...d, ...patch } : d)));
}

export function clearDrawings(doc: DrawingDoc) {
  return doc.drawings.length === 0 ? doc : commit(doc, []);
}

export function undo(doc: DrawingDoc): DrawingDoc {
  if (doc.past.length === 0) return doc;
  const prev = doc.past[doc.past.length - 1];
  return { drawings: prev, past: doc.past.slice(0, -1), future: [doc.drawings, ...doc.future] };
}

export function redo(doc: DrawingDoc): DrawingDoc {
  if (doc.future.length === 0) return doc;
  const [next, ...rest] = doc.future;
  return { drawings: next, past: [...doc.past, doc.drawings], future: rest };
}

export const canUndo = (doc: DrawingDoc) => doc.past.length > 0;
export const canRedo = (doc: DrawingDoc) => doc.future.length > 0;
