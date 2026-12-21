import { beforeEach, describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { addDrawing, canRedo, canUndo, clearDrawings, emptyDoc, redo, removeDrawing, undo, updateDrawing, MAX_HISTORY } from "../history";
import { barIndexAt, fibLevels, measure, snapToOhlc, timeAtIndex } from "../geometry";
import type { Drawing } from "../types";

// localStorage in-memory untuk menguji persistensi zustand.
class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
const storage = new MemoryStorage();
(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = storage;

const d = (id: string, price = 100): Drawing => ({ id, type: "hline", points: [{ time: 1, price }], createdAt: 0 });

describe("riwayat Undo/Redo (pure)", () => {
  it("add → undo → redo", () => {
    let doc = addDrawing(emptyDoc(), d("a"));
    doc = addDrawing(doc, d("b"));
    expect(doc.drawings.map((x) => x.id)).toEqual(["a", "b"]);
    doc = undo(doc);
    expect(doc.drawings.map((x) => x.id)).toEqual(["a"]);
    expect(canRedo(doc)).toBe(true);
    doc = redo(doc);
    expect(doc.drawings.map((x) => x.id)).toEqual(["a", "b"]);
    expect(canRedo(doc)).toBe(false);
  });

  it("aksi baru setelah undo menghapus future", () => {
    let doc = addDrawing(addDrawing(emptyDoc(), d("a")), d("b"));
    doc = undo(doc);
    doc = addDrawing(doc, d("c"));
    expect(doc.drawings.map((x) => x.id)).toEqual(["a", "c"]);
    expect(canRedo(doc)).toBe(false);
  });

  it("remove, update, clear bisa di-undo", () => {
    let doc = addDrawing(addDrawing(emptyDoc(), d("a")), d("b"));
    doc = removeDrawing(doc, "a");
    expect(doc.drawings.map((x) => x.id)).toEqual(["b"]);
    doc = updateDrawing(doc, "b", { text: "catatan" });
    expect(doc.drawings[0].text).toBe("catatan");
    doc = clearDrawings(doc);
    expect(doc.drawings).toEqual([]);
    doc = undo(undo(undo(doc)));
    expect(doc.drawings.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("operasi tanpa efek tidak menambah riwayat", () => {
    const doc = emptyDoc();
    expect(removeDrawing(doc, "x")).toBe(doc);
    expect(clearDrawings(doc)).toBe(doc);
    expect(undo(doc)).toBe(doc);
    expect(redo(doc)).toBe(doc);
    expect(canUndo(doc)).toBe(false);
  });

  it("riwayat dibatasi", () => {
    let doc = emptyDoc();
    for (let i = 0; i < MAX_HISTORY + 20; i++) doc = addDrawing(doc, d(`x${i}`));
    expect(doc.past.length).toBe(MAX_HISTORY);
  });
});

describe("geometri", () => {
  const bars: OhlcBar[] = [0, 1, 2, 3].map((i) => ({ time: 1000 + i * 100, open: 10 + i, high: 12 + i, low: 9 + i, close: 11 + i, volume: 1 }));

  it("level Fibonacci: 0 = titik B, 1 = titik A", () => {
    const lv = fibLevels({ time: 0, price: 200 }, { time: 1, price: 100 });
    expect(lv.map((l) => l.level)).toEqual([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]);
    expect(lv[0].price).toBe(100);
    expect(lv[3].price).toBe(150);
    expect(lv[4].price).toBeCloseTo(161.8, 10);
    expect(lv[6].price).toBe(200);
  });

  it("indeks bar: exact, terdekat, dan ekstrapolasi", () => {
    expect(barIndexAt(bars, 1200)).toBe(2);
    expect(barIndexAt(bars, 1240)).toBe(2);
    expect(barIndexAt(bars, 1260)).toBe(3);
    expect(barIndexAt(bars, 1500)).toBe(5);
    expect(barIndexAt(bars, 800)).toBe(-2);
    expect(timeAtIndex(bars, 5)).toBe(1500);
    expect(timeAtIndex(bars, -1)).toBe(900);
  });

  it("measure: delta, persen, jumlah bar", () => {
    expect(measure(bars, { time: 1000, price: 100 }, { time: 1300, price: 110 })).toEqual({ delta: 10, pct: 10, bars: 3 });
  });

  it("weak magnet snap ke O/H/L/C terdekat", () => {
    // bar[1]: O11 H13 L10 C12
    expect(snapToOhlc(bars, { time: 1110, price: 12.9 })).toEqual({ time: 1100, price: 13 });
    expect(snapToOhlc(bars, { time: 1100, price: 10.2 })).toEqual({ time: 1100, price: 10 });
  });
});

describe("useDrawingStore — per simbol & persistensi", () => {
  beforeEach(async () => {
    storage.clear();
    const { useDrawingStore } = await import("@/store/useDrawingStore");
    useDrawingStore.setState({ docs: {}, tool: "cursor", stayInDrawingMode: false, locked: false, hidden: false, magnet: false });
  });

  it("gambar disimpan per MARKET:SYMBOL dan undo/redo per simbol", async () => {
    const { useDrawingStore } = await import("@/store/useDrawingStore");
    const s = useDrawingStore.getState();
    s.add("IDX:BBCA", d("a"));
    s.add("IDX:BBCA", d("b"));
    s.add("US:NVDA", d("n"));
    useDrawingStore.getState().undo("IDX:BBCA");
    const st = useDrawingStore.getState();
    expect(st.docs["IDX:BBCA"].drawings.map((x) => x.id)).toEqual(["a"]);
    expect(st.docs["US:NVDA"].drawings.map((x) => x.id)).toEqual(["n"]);
    useDrawingStore.getState().redo("IDX:BBCA");
    expect(useDrawingStore.getState().docs["IDX:BBCA"].drawings).toHaveLength(2);
  });

  it("tanpa Stay in Drawing Mode, tool kembali ke cursor setelah menggambar", async () => {
    const { useDrawingStore } = await import("@/store/useDrawingStore");
    useDrawingStore.getState().setTool("trend");
    useDrawingStore.getState().add("IDX:BBCA", d("a"));
    expect(useDrawingStore.getState().tool).toBe("cursor");
    useDrawingStore.getState().toggleStay();
    useDrawingStore.getState().setTool("fib");
    useDrawingStore.getState().add("IDX:BBCA", d("b"));
    expect(useDrawingStore.getState().tool).toBe("fib");
  });

  it("Lock All mencegah perubahan", async () => {
    const { useDrawingStore } = await import("@/store/useDrawingStore");
    useDrawingStore.getState().add("IDX:BBCA", d("a"));
    useDrawingStore.getState().toggleLock();
    useDrawingStore.getState().remove("IDX:BBCA", "a");
    useDrawingStore.getState().clear("IDX:BBCA");
    useDrawingStore.getState().add("IDX:BBCA", d("b"));
    expect(useDrawingStore.getState().docs["IDX:BBCA"].drawings.map((x) => x.id)).toEqual(["a"]);
  });

  it("gambar tersimpan ke localStorage (tanpa riwayat) dan dipulihkan", async () => {
    const { useDrawingStore, DRAWINGS_STORAGE_KEY } = await import("@/store/useDrawingStore");
    useDrawingStore.getState().add("IDX:BBCA", d("a", 9875));
    useDrawingStore.getState().toggleMagnet();
    const raw = JSON.parse(storage.getItem(DRAWINGS_STORAGE_KEY)!);
    expect(raw.state.docs).toEqual({ "IDX:BBCA": { drawings: [d("a", 9875)] } });
    expect(raw.state.magnet).toBe(true);
    expect(raw.state.docs["IDX:BBCA"].past).toBeUndefined();

    useDrawingStore.setState({ docs: {}, magnet: false });
    storage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(raw));
    await useDrawingStore.persist.rehydrate();
    const st = useDrawingStore.getState();
    expect(st.docs["IDX:BBCA"].drawings[0].points[0].price).toBe(9875);
    expect(st.docs["IDX:BBCA"].past).toEqual([]);
    expect(st.magnet).toBe(true);
  });

  it("data tersimpan rusak tidak membuat crash", async () => {
    const { useDrawingStore, DRAWINGS_STORAGE_KEY } = await import("@/store/useDrawingStore");
    storage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify({ state: { docs: { "IDX:BBCA": { drawings: "x" } } }, version: 1 }));
    await useDrawingStore.persist.rehydrate();
    expect(useDrawingStore.getState().docs["IDX:BBCA"].drawings).toEqual([]);
  });
});
