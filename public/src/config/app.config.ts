/**
 * Konfigurasi global aplikasi.
 * Ganti nama aplikasi, simbol default, atau zona waktu cukup dari file ini.
 */
export const APP_CONFIG = {
  /** Nama aplikasi (sementara). Dipakai di header, judul tab, dan modal. */
  name: "Terminal Pasar",
  /** Inisial untuk logo kecil di header. */
  shortName: "TP",
  tagline: "Riset pasar lintas aset",
  description:
    "Terminal riset pasar finansial lintas aset: IDX, US Equities, Crypto, Commodities, FX, dan Macro.",

  /** Simbol yang tampil pertama kali di panel detail aset. */
  defaultSymbol: { market: "IDX", symbol: "BBCA" },
  defaultInterval: "1D",

  /** Zona waktu jam di footer Superchart. */
  timeZone: "Asia/Jakarta",
  timeZoneLabel: "WIB",

  /** Label indikator status data di header (Fase 1 masih mock). */
  feedStatus: { label: "LIVE", mode: "Poll" },

  /** Kunci localStorage. */
  storageKeys: {
    theme: "terminal-pasar:theme",
    state: "terminal-pasar:state",
    auth: "terminal-pasar:auth",
  },
} as const;

export type AppConfig = typeof APP_CONFIG;
