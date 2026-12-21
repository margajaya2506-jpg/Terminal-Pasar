import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OhlcBar } from "@/data/types";
import { DRAWING_COLORS, beginDrag, dashArray, dragTo, endDrag, mergeStyle, moveHandle, resolveStyle, translatePoints } from "../edit";
import type { Drawing } from "../types";

// localStorage in-memory untuk store zustand (persist).
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
});
const { useDrawingStore } = await import("@/store/useDrawingStore");

const DAY = 86_400;
const T0 = 1_790_000_000;
const bars: OhlcBar[] = Array.from({ length: 50 }, (_, i) => ({ time: T0 + i * DAY, open: 100, high: 110, low: 90, close: 105, volume: 1 }));
const at = (i: number) => T0 + i * DAY;
const trend: Drawing = { id: "t1", type: "trend", points: [{ time: at(10), price: 100 }, { time: at(20), price: 120 }], createdAt: 0 };

describe("drag titik kontrol", () => {
  it("hanya titik yang diseret yang berubah", () => {
    expect(moveHandle(trend.points, 1, { time: at(25), price: 130 })).toEqual([trend.points[0], { time: at(25), price: 130 }]);
  });

  it("sesi drag handle: banyak gerakan, satu hasil akhir", () => {
    let s = beginDrag(trend, { kind: "handle", index: 0 }, trend.points[0]);
    for (let i = 1; i <= 5; i++) s = dragTo(s, { time: at(10 + i), price: 100 - i }, bars);
    expect(s.points[0]).toEqual({ time: at(15), price: 95 });
    expect(s.points[1]).toEqual(trend.points[1]);
    expect(endDrag(s)).toEqual({ id: "t1", points: [{ time: at(15), price: 95 }, trend.points[1]] });
  });

  it("klik tanpa gerakan (atau kembali ke posisi semula) → tidak ada commit", () => {
    const s = beginDrag(trend, { kind: "handle", index: 1 }, trend.points[1]);
    expect(endDrag(s)).toBeNull();
    expect(endDrag(dragTo(dragTo(s, { time: at(30), price: 1 }, bars), trend.points[1], bars))).toBeNull();
  });
});

describe("drag badan shape", () => {
  it("menggeser semua titik dengan selisih bar & harga yang sama", () => {
    const moved = translatePoints(bars, trend, { time: at(12), price: 105 }, { time: at(17), price: 101 });
    expect(moved).toEqual([
      { time: at(15), price: 96 },
      { time: at(25), price: 116 },
    ]);
    // jarak relatif tetap: 10 bar & +20 harga
    expect((moved[1].time - moved[0].time) / DAY).toBe(10);
    expect(moved[1].price - moved[0].price).toBe(20);
  });

  it("melewati bar terakhir tetap konsisten (ekstrapolasi waktu)", () => {
    const moved = translatePoints(bars, trend, { time: at(20), price: 0 }, { time: at(45), price: 0 });
    expect(moved.map((p) => (p.time - T0) / DAY)).toEqual([35, 45 + 0]);
    const far = translatePoints(bars, trend, { time: at(20), price: 0 }, { time: at(55), price: 0 });
    expect(far.map((p) => (p.time - T0) / DAY)).toEqual([45, 55]);
  });

  it("hline hanya bergeser vertikal", () => {
    const h: Drawing = { id: "h", type: "hline", points: [{ time: at(5), price: 100 }], createdAt: 0 };
    expect(translatePoints(bars, h, { time: at(5), price: 100 }, { time: at(40), price: 112.5 })).toEqual([{ time: at(5), price: 112.5 }]);
  });

  it("sesi drag badan memakai titik asal, bukan titik hasil gerakan sebelumnya", () => {
    let s = beginDrag(trend, { kind: "body" }, { time: at(15), price: 110 });
    s = dragTo(s, { time: at(16), price: 111 }, bars);
    s = dragTo(s, { time: at(18), price: 112 }, bars);
    expect(endDrag(s)!.points).toEqual([
      { time: at(13), price: 102 },
      { time: at(23), price: 122 },
    ]);
  });
});

describe("gaya", () => {
  it("default kompatibel dengan data lama tanpa style", () => {
    expect(resolveStyle({ type: "trend" }, "#4c8dff")).toEqual({ color: "#4c8dff", width: 1.5, dash: "solid" });
    expect(resolveStyle({ type: "hline" }, "#4c8dff").dash).toBe("dashed");
    expect(resolveStyle({ type: "rect", style: { color: "#ef4444", width: 3, dash: "dotted" } }, "#000")).toEqual({ color: "#ef4444", width: 3, dash: "dotted" });
  });

  it("6 warna preset, dasharray per gaya, merge tidak menghapus nilai lama", () => {
    expect(DRAWING_COLORS.map((c) => c.label)).toEqual(["Biru", "Hijau", "Merah", "Kuning", "Ungu", "Netral"]);
    expect(dashArray("solid", 2)).toBeUndefined();
    expect(dashArray("dashed", 2)).toBe("10 7");
    expect(dashArray("dotted", 1)).toBe("1 4");
    expect(mergeStyle({ ...trend, style: { color: "#f00" } }, { width: 2 })).toEqual({ color: "#f00", width: 2 });
  });
});

describe("integrasi store: satu drag = satu langkah Undo", () => {
  const KEY = "IDX:TEST";
  beforeEach(() => {
    useDrawingStore.setState({ docs: {}, locked: false, selectedId: null, tool: "cursor" });
    useDrawingStore.getState().add(KEY, trend);
  });
  const doc = () => useDrawingStore.getState().docs[KEY];

  it("drag handle → update sekali → Undo memulihkan titik semula", () => {
    const pastBefore = doc().past.length;
    let s = beginDrag(trend, { kind: "handle", index: 1 }, trend.points[1]);
    for (let i = 0; i < 30; i++) s = dragTo(s, { time: at(20 + (i % 5)), price: 120 + i }, bars);
    const r = endDrag(s)!;
    useDrawingStore.getState().update(KEY, r.id, { points: r.points });
    expect(doc().past.length).toBe(pastBefore + 1);
    expect(doc().drawings[0].points[1]).toEqual({ time: at(24), price: 149 });
    useDrawingStore.getState().undo(KEY);
    expect(doc().drawings[0].points).toEqual(trend.points);
  });

  it("perubahan style tersimpan dan bisa di-undo", () => {
    useDrawingStore.getState().update(KEY, "t1", { style: mergeStyle(trend, { color: "#22c55e" }) });
    const cur = doc().drawings[0];
    useDrawingStore.getState().update(KEY, "t1", { style: mergeStyle(cur, { width: 3, dash: "dashed" }) });
    expect(doc().drawings[0].style).toEqual({ color: "#22c55e", width: 3, dash: "dashed" });
    expect(JSON.parse(mem.get("terminal-pasar:drawings")!).state.docs[KEY].drawings[0].style).toEqual({ color: "#22c55e", width: 3, dash: "dashed" });
    useDrawingStore.getState().undo(KEY);
    expect(doc().drawings[0].style).toEqual({ color: "#22c55e" });
  });

  it("data lama di localStorage tanpa style tetap termuat", async () => {
    mem.set("terminal-pasar:drawings", JSON.stringify({ state: { docs: { [KEY]: { drawings: [{ id: "old", type: "trend", points: trend.points, createdAt: 1 }] } } }, version: 1 }));
    await useDrawingStore.persist.rehydrate();
    expect(doc().drawings[0]).toMatchObject({ id: "old", type: "trend" });
    expect(doc().drawings[0].style).toBeUndefined();
  });
});
