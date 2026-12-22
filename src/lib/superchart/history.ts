import type { OhlcBar } from "@/data/types";

/** Ambang `visibleLogicalRange.from` yang dianggap "mentok kiri". */
export const LEFT_EDGE_THRESHOLD = 5;
/** Maksimal batch histori lama Binance per simbol/interval. */
export const MAX_HISTORY_LOADS = 4;

/**
 * Gabungkan batch histori lama ke depan deret yang sudah ada.
 * Timestamp kembar dibuang (bar yang sudah tampil dipertahankan), hasil urut naik.
 * Mengembalikan array yang sama bila tidak ada bar baru (referensi stabil, tidak memicu render ulang).
 */
export function mergeOlderBars(current: readonly OhlcBar[], older: readonly OhlcBar[]): OhlcBar[] {
  if (older.length === 0) return current as OhlcBar[];
  const seen = new Set(current.map((b) => b.time));
  const fresh = older.filter((b) => {
    if (seen.has(b.time)) return false;
    seen.add(b.time);
    return true;
  });
  if (fresh.length === 0) return current as OhlcBar[];
  return [...fresh, ...current].sort((a, b) => a.time - b.time);
}

/**
 * Terapkan candle live (WebSocket) ke deret: timestamp sama → ganti bar terakhir; lebih baru → tambah di akhir;
 * lebih lama → diabaikan. Mengembalikan array yang sama bila tidak ada perubahan.
 */
export function applyLiveBar(bars: readonly OhlcBar[], live: OhlcBar | null): OhlcBar[] {
  if (!live || bars.length === 0) return bars as OhlcBar[];
  const last = bars[bars.length - 1];
  if (live.time < last.time) return bars as OhlcBar[];
  if (live.time === last.time) {
    if (live.open === last.open && live.high === last.high && live.low === last.low && live.close === last.close && live.volume === last.volume) {
      return bars as OhlcBar[];
    }
    return [...bars.slice(0, -1), live];
  }
  return [...bars, live];
}

/**
 * Gabungkan candle stream yang sudah tutup (urut waktu) lalu candle live ke bar REST. Tanpa ini candle yang baru tutup
 * kembali ke snapshot REST lama (belum final) begitu candle berikutnya dimulai, dan candle di antaranya hilang.
 */
export function applyLiveBars(bars: readonly OhlcBar[], closed: readonly OhlcBar[], live: OhlcBar | null): OhlcBar[] {
  let out = bars as OhlcBar[];
  for (const b of closed) out = applyLiveBar(out, b);
  return applyLiveBar(out, live);
}

/** Waktu (Unix detik) untuk `endTime` batch berikutnya: tepat sebelum bar paling awal. */
export function olderEndTime(bars: readonly OhlcBar[]): number | null {
  return bars.length > 0 ? bars[0].time - 1 : null;
}
