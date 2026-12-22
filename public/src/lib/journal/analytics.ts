/** Analitik Trading Journal (pure TypeScript). */
import { feeRates } from "./fees";
import type { JournalEntry, JournalSide } from "./types";

export interface JournalKpi {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalNetPnl: number;
  /** Total profit ÷ |total loss|; `null` bila tidak ada trade rugi. */
  profitFactor: number | null;
  avgWinPct: number;
  avgLossPct: number;
}

export interface JournalBreakdownRow extends JournalKpi {
  key: string;
}

/** Bulatkan 2 desimal (half-up, tahan galat floating point: 9,575 → 9,58). */
const r2 = (x: number) => Math.round((x + Math.sign(x) * Number.EPSILON * Math.max(1, Math.abs(x))) * 100) / 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

export function journalKpi(entries: readonly JournalEntry[]): JournalKpi {
  const wins = entries.filter((e) => e.netPnl > 0);
  const losses = entries.filter((e) => e.netPnl < 0);
  const grossWin = wins.reduce((a, e) => a + e.netPnl, 0);
  const grossLoss = losses.reduce((a, e) => a + e.netPnl, 0);
  return {
    totalTrades: entries.length,
    wins: wins.length,
    losses: losses.length,
    winRatePct: entries.length ? r2((wins.length / entries.length) * 100) : 0,
    totalNetPnl: r2(entries.reduce((a, e) => a + e.netPnl, 0)),
    profitFactor: grossLoss < 0 ? r2(grossWin / Math.abs(grossLoss)) : null,
    avgWinPct: r2(mean(wins.map((e) => e.returnPct))),
    avgLossPct: r2(mean(losses.map((e) => e.returnPct))),
  };
}

/** Kelompokkan & hitung KPI per kunci, urut total net PnL tertinggi. */
export function breakdownBy(entries: readonly JournalEntry[], keyOf: (e: JournalEntry) => string): JournalBreakdownRow[] {
  const groups = new Map<string, JournalEntry[]>();
  for (const e of entries) {
    const k = keyOf(e) || "—";
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.entries()].map(([key, list]) => ({ key, ...journalKpi(list) })).sort((a, b) => b.totalNetPnl - a.totalNetPnl || b.totalTrades - a.totalTrades);
}

export const byStyle = (entries: readonly JournalEntry[]) => breakdownBy(entries, (e) => e.style);
export const byTag = (entries: readonly JournalEntry[]) => breakdownBy(entries, (e) => e.tag);
export const bySymbol = (entries: readonly JournalEntry[], limit = 5) => breakdownBy(entries, (e) => `${e.market}:${e.symbol}`).slice(0, limit);

/** Tag paling menghasilkan profit dan tag yang paling sering rugi. */
export function tagHighlights(entries: readonly JournalEntry[]): { bestTag: JournalBreakdownRow | null; worstTag: JournalBreakdownRow | null } {
  const rows = byTag(entries);
  const best = rows.find((r) => r.totalNetPnl > 0) ?? null;
  const losers = rows.filter((r) => r.losses > 0).sort((a, b) => b.losses - a.losses || a.totalNetPnl - b.totalNetPnl);
  return { bestTag: best, worstTag: losers[0] ?? null };
}

/** Net PnL & return % sebuah trade (dipakai form Catat Trade). */
export function computeTradePnl(input: { side: JournalSide; entryPrice: number; exitPrice: number; qty: number; fees: number }): { netPnl: number; returnPct: number } {
  const { side, entryPrice, exitPrice, qty, fees } = input;
  const gross = side === "LONG" ? qty * (exitPrice - entryPrice) : qty * (entryPrice - exitPrice);
  const netPnl = gross - fees;
  const capital = qty * entryPrice;
  return { netPnl: r2(netPnl), returnPct: capital > 0 ? r2((netPnl / capital) * 100) : 0 };
}

/** Fee default (beli + jual) untuk satu trade. */
export function estimateFees(market: string, side: JournalSide, entryPrice: number, exitPrice: number, qty: number): number {
  const { buyFeePct, sellFeePct } = feeRates(market);
  const buy = side === "LONG" ? entryPrice : exitPrice;
  const sell = side === "LONG" ? exitPrice : entryPrice;
  return r2(qty * buy * (buyFeePct / 100) + qty * sell * (sellFeePct / 100));
}

export const CSV_COLUMNS = ["id", "date", "symbol", "market", "side", "style", "entryPrice", "exitPrice", "qty", "fees", "netPnl", "returnPct", "tag", "note"] as const;

/** Escape satu sel CSV (RFC 4180) + netralkan awalan formula (=, +, -, @) di kolom teks agar aman dibuka di Excel. */
function cell(v: unknown, text: boolean): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const TEXT_COLS = new Set<string>(["id", "date", "symbol", "market", "side", "style", "tag", "note"]);

/** CSV siap Excel: header + satu baris per entri, CRLF, angka memakai titik desimal. */
export function journalToCsv(entries: readonly JournalEntry[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const e of entries) lines.push(CSV_COLUMNS.map((c) => cell(e[c], TEXT_COLS.has(c))).join(","));
  return lines.join("\r\n") + "\r\n";
}
