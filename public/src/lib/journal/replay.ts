import type { ChartInterval, MarketCode } from "@/data/types";
import type { BacktestTrade } from "@/lib/backtest/types";
import { modeForInterval } from "@/lib/quant/adaptiveSetup";
import type { JournalEntry } from "./types";

const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Trade tertutup Bar Replay → entri Journal (LONG, gaya dari timeframe, tanggal exit UTC).
 * `sourceRef` unik per trade agar tombol "Simpan ke Journal" tidak menyimpan dobel.
 */
export function replayTradesToJournal(
  trades: readonly BacktestTrade[],
  ctx: { symbol: string; market: MarketCode; interval: ChartInterval },
): Array<Omit<JournalEntry, "id">> {
  return trades.map((t) => ({
    date: new Date(t.exitTime * 1000).toISOString().slice(0, 10),
    symbol: ctx.symbol,
    market: ctx.market,
    side: "LONG",
    style: modeForInterval(ctx.interval),
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    qty: t.qty,
    fees: r2(t.fees),
    netPnl: r2(t.netPnl),
    returnPct: r2(t.returnPct),
    tag: "",
    note: `Bar Replay ${ctx.interval} · keluar ${t.exitReason}`,
    source: "replay",
    sourceRef: `replay|${ctx.market}:${ctx.symbol}|${ctx.interval}|${t.entryTime}|${t.exitTime}|${t.qty}|${t.entryPrice}`,
  }));
}
