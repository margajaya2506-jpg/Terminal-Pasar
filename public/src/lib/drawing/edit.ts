/**
 * Logika edit gambar (tanpa DOM): gaya, drag titik kontrol, dan drag badan shape.
 * Komponen hanya meneruskan titik data dari kursor; commit ke store terjadi sekali di `endDrag`.
 */
import type { OhlcBar } from "@/data/types";
import { barIndexAt, timeAtIndex } from "./geometry";
import type { DataPoint, Drawing, DrawingStyle, LineDash } from "./types";

export const DRAWING_COLORS = [
  { id: "blue", label: "Biru", hex: "#3b82f6" },
  { id: "green", label: "Hijau", hex: "#22c55e" },
  { id: "red", label: "Merah", hex: "#ef4444" },
  { id: "amber", label: "Kuning", hex: "#f59e0b" },
  { id: "purple", label: "Ungu", hex: "#a855f7" },
  { id: "neutral", label: "Netral", hex: "#94a3b8" },
] as const;

export const DRAWING_WIDTHS = [1, 2, 3] as const;
export const DRAWING_DASHES: { id: LineDash; label: string }[] = [
  { id: "solid", label: "Solid" },
  { id: "dashed", label: "Dashed" },
  { id: "dotted", label: "Dotted" },
];

/** Gaya efektif: nilai tersimpan, atau default per tipe (hline putus-putus, lainnya solid). */
export function resolveStyle(d: Pick<Drawing, "type" | "style">, fallbackColor: string): Required<DrawingStyle> {
  return {
    color: d.style?.color ?? fallbackColor,
    width: d.style?.width ?? (d.type === "rect" || d.type === "measure" ? 1 : 1.5),
    dash: d.style?.dash ?? (d.type === "hline" ? "dashed" : "solid"),
  };
}

/** `stroke-dasharray` SVG untuk gaya garis & ketebalannya. */
export function dashArray(dash: LineDash, width: number): string | undefined {
  if (dash === "dashed") return `${Math.round(width * 4 + 2)} ${Math.round(width * 3 + 1)}`;
  if (dash === "dotted") return `${Math.max(1, Math.round(width))} ${Math.round(width * 2 + 2)}`;
  return undefined;
}

/** Gabungkan patch gaya ke gaya lama (data lama tanpa `style` tetap valid). */
export const mergeStyle = (d: Drawing, patch: DrawingStyle): DrawingStyle => ({ ...d.style, ...patch });

/* ---------------- drag ---------------- */

export type DragTarget = { kind: "handle"; index: number } | { kind: "body" };

export interface DragSession {
  id: string;
  target: DragTarget;
  /** Gambar saat drag dimulai (titik asli). */
  origin: Drawing;
  /** Titik data kursor saat mouse down (untuk drag badan). */
  start: DataPoint;
  /** Titik yang sedang ditampilkan selama drag. */
  points: DataPoint[];
}

export function beginDrag(d: Drawing, target: DragTarget, start: DataPoint): DragSession {
  return { id: d.id, target, origin: d, start, points: d.points };
}

/** Pindahkan satu titik kontrol ke posisi kursor. */
export function moveHandle(points: readonly DataPoint[], index: number, p: DataPoint): DataPoint[] {
  return points.map((q, i) => (i === index ? { time: p.time, price: p.price } : q));
}

/**
 * Geser seluruh gambar mengikuti selisih kursor, mempertahankan jarak antar titik
 * (selisih indeks bar & selisih harga). `hline` hanya bergeser secara vertikal.
 */
export function translatePoints(bars: readonly OhlcBar[], d: Drawing, from: DataPoint, to: DataPoint): DataPoint[] {
  const dPrice = to.price - from.price;
  if (d.type === "hline") return d.points.map((p) => ({ time: p.time, price: p.price + dPrice }));
  const dIdx = barIndexAt(bars, to.time) - barIndexAt(bars, from.time);
  return d.points.map((p) => ({ time: dIdx === 0 ? p.time : timeAtIndex(bars, barIndexAt(bars, p.time) + dIdx), price: p.price + dPrice }));
}

export function dragTo(s: DragSession, p: DataPoint, bars: readonly OhlcBar[]): DragSession {
  const points = s.target.kind === "handle" ? moveHandle(s.origin.points, s.target.index, p) : translatePoints(bars, s.origin, s.start, p);
  return { ...s, points };
}

const samePoints = (a: readonly DataPoint[], b: readonly DataPoint[]) =>
  a.length === b.length && a.every((p, i) => p.time === b[i].time && p.price === b[i].price);

/** Hasil akhir drag: `null` bila tidak ada perubahan (klik biasa) sehingga tidak masuk riwayat Undo. */
export function endDrag(s: DragSession): { id: string; points: DataPoint[] } | null {
  return samePoints(s.points, s.origin.points) ? null : { id: s.id, points: s.points };
}
