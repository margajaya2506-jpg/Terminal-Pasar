import type { MarketCode } from "@/data/types";

export type JournalSide = "LONG" | "SHORT";
export type JournalStyle = "SCALP" | "INTRADAY" | "SWING";

export const JOURNAL_TAGS = ["Sesuai Plan", "Breakout", "Pullback", "FOMO", "Cut Loss Telat", "Take Profit Cepat"] as const;
export const JOURNAL_STYLES: JournalStyle[] = ["SCALP", "INTRADAY", "SWING"];

export interface JournalEntry {
  id: string;
  /** Tanggal trade (YYYY-MM-DD). */
  date: string;
  symbol: string;
  market: MarketCode;
  side: JournalSide;
  style: JournalStyle;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  fees: number;
  netPnl: number;
  returnPct: number;
  tag: string;
  note: string;
  /** Asal catatan (manual atau Bar Replay) — opsional, untuk mencegah dobel simpan. */
  source?: "manual" | "replay";
  sourceRef?: string;
}
