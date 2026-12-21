export type DrawingTool = "cursor" | "trend" | "hline" | "fib" | "measure" | "rect" | "text";

export type ShapeType = Exclude<DrawingTool, "cursor">;

/** Titik dalam koordinat data (bukan piksel). `time` = unix detik. */
export interface DataPoint {
  time: number;
  price: number;
}

export type LineDash = "solid" | "dashed" | "dotted";

/** Gaya opsional per gambar; data lama tanpa `style` memakai default tema. */
export interface DrawingStyle {
  color?: string;
  width?: number;
  dash?: LineDash;
}

export interface Drawing {
  id: string;
  type: ShapeType;
  points: DataPoint[];
  text?: string;
  style?: DrawingStyle;
  createdAt: number;
}

/** Jumlah klik yang dibutuhkan tiap tool. */
export const TOOL_POINTS: Record<ShapeType, 1 | 2> = {
  trend: 2,
  hline: 1,
  fib: 2,
  measure: 2,
  rect: 2,
  text: 1,
};
