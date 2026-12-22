/**
 * Tata letak label teks di dalam kotak Auto Setup (pure). SVG tidak mengenal `text-overflow`, jadi label
 * dipotong manual dengan "…" dan dibatasi `clipPath`, menyisakan padding kanan aman agar tidak menimpa
 * badge harga di sumbu kanan.
 */

export type SetupLabelMode = "full" | "compact" | "hidden";

/** Lebar kotak di bawah ini: label ringkas (`SL`, `ENTRY`, `TP1`, `TP2`). */
export const LABEL_COMPACT_BELOW = 210;
/** Lebar kotak di bawah ini: label disembunyikan. */
export const LABEL_HIDDEN_BELOW = 110;
/** Jarak kiri label dari tepi kotak. */
export const LABEL_LEFT_PAD = 6;
/** Padding kanan aman sebelum tepi kanan kotak (sumbu harga). */
export const LABEL_SAFE_RIGHT_PAD = 14;
/** Perkiraan lebar satu karakter font 10px semibold (tabular-nums). */
export const LABEL_CHAR_PX = 6.2;

export function setupLabelMode(boxWidth: number): SetupLabelMode {
  if (!(boxWidth >= LABEL_HIDDEN_BELOW)) return "hidden";
  return boxWidth < LABEL_COMPACT_BELOW ? "compact" : "full";
}

/** Lebar teks yang tersedia di dalam kotak setelah padding kiri dan padding kanan aman. */
export function labelMaxWidth(boxWidth: number): number {
  return Math.max(0, boxWidth - LABEL_LEFT_PAD - LABEL_SAFE_RIGHT_PAD);
}

/** Potong teks dengan "…" agar perkiraan lebarnya ≤ `maxPx`. */
export function ellipsize(text: string, maxPx: number, charPx = LABEL_CHAR_PX): string {
  const chars = Array.from(text);
  const maxChars = Math.floor(maxPx / charPx);
  if (chars.length <= maxChars) return text;
  if (maxChars <= 1) return "";
  return `${chars.slice(0, maxChars - 1).join("").trimEnd()}…`;
}

/** Label yang akan ditampilkan untuk lebar kotak tertentu (`null` = tidak digambar). */
export function fitSetupLabel(full: string, compact: string, boxWidth: number): string | null {
  const mode = setupLabelMode(boxWidth);
  if (mode === "hidden") return null;
  const text = ellipsize(mode === "full" ? full : compact, labelMaxWidth(boxWidth));
  return text === "" ? null : text;
}
