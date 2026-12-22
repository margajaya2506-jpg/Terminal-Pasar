import { describe, expect, it } from "vitest";
import type { BacktestTrade } from "@/lib/backtest/types";
import { CSV_COLUMNS, byStyle, bySymbol, byTag, computeTradePnl, estimateFees, journalKpi, journalToCsv, tagHighlights } from "../analytics";
import { replayTradesToJournal } from "../replay";
import type { JournalEntry } from "../types";

let n = 0;
const e = (p: Partial<JournalEntry>): JournalEntry => ({
  id: `t${++n}`,
  date: "2026-12-01",
  symbol: "BBCA",
  market: "IDX",
  side: "LONG",
  style: "SWING",
  entryPrice: 1_000,
  exitPrice: 1_100,
  qty: 100,
  fees: 400,
  netPnl: 0,
  returnPct: 0,
  tag: "Sesuai Plan",
  note: "",
  ...p,
});

const sample: JournalEntry[] = [
  e({ style: "SCALP", tag: "Breakout", netPnl: 300, returnPct: 3 }),
  e({ style: "SCALP", tag: "FOMO", netPnl: -200, returnPct: -2 }),
  e({ style: "SCALP", tag: "FOMO", netPnl: -100, returnPct: -1, symbol: "TLKM" }),
  e({ style: "SWING", tag: "Sesuai Plan", netPnl: 1_000, returnPct: 10 }),
  e({ style: "INTRADAY", tag: "Pullback", netPnl: 0, returnPct: 0, symbol: "BTCUSDT", market: "CRYPTO" }),
];

describe("journalKpi", () => {
  it("total, W/L, win rate, net PnL, profit factor, avg win/loss %", () => {
    expect(journalKpi(sample)).toEqual({
      totalTrades: 5,
      wins: 2,
      losses: 2,
      winRatePct: 40,
      totalNetPnl: 1_000,
      profitFactor: 4.33,
      avgWinPct: 6.5,
      avgLossPct: -1.5,
    });
    expect(journalKpi([])).toMatchObject({ totalTrades: 0, winRatePct: 0, profitFactor: null });
    expect(journalKpi([e({ netPnl: 5, returnPct: 1 })]).profitFactor).toBeNull();
  });
});

describe("breakdown", () => {
  it("per gaya trading, urut net PnL", () => {
    const rows = byStyle(sample);
    // SCALP & INTRADAY sama-sama 0 → yang lebih banyak trade lebih dulu.
    expect(rows.map((r) => r.key)).toEqual(["SWING", "SCALP", "INTRADAY"]);
    expect(rows.find((r) => r.key === "SCALP")).toMatchObject({ totalTrades: 3, wins: 1, losses: 2, totalNetPnl: 0, profitFactor: 1 });
  });

  it("per tag: tag paling untung vs paling sering rugi", () => {
    const rows = byTag(sample);
    expect(rows[0]).toMatchObject({ key: "Sesuai Plan", totalNetPnl: 1_000 });
    expect(rows.at(-1)).toMatchObject({ key: "FOMO", losses: 2, totalNetPnl: -300 });
    const hi = tagHighlights(sample);
    expect(hi.bestTag?.key).toBe("Sesuai Plan");
    expect(hi.worstTag?.key).toBe("FOMO");
  });

  it("simbol teratas (MARKET:SYMBOL) dibatasi jumlahnya", () => {
    const rows = bySymbol(sample, 2);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ key: "IDX:BBCA", totalTrades: 3, totalNetPnl: 1_100 });
  });
});

describe("PnL & fee trade", () => {
  it("LONG/SHORT net PnL dan return %, fee default IDX 0,15%/0,25%", () => {
    expect(computeTradePnl({ side: "LONG", entryPrice: 1_000, exitPrice: 1_100, qty: 100, fees: 425 })).toEqual({ netPnl: 9_575, returnPct: 9.58 });
    expect(computeTradePnl({ side: "SHORT", entryPrice: 100, exitPrice: 90, qty: 10, fees: 1.9 })).toEqual({ netPnl: 98.1, returnPct: 9.81 });
    expect(estimateFees("IDX", "LONG", 1_000, 1_100, 100)).toBe(150 + 275);
    expect(estimateFees("US", "LONG", 100, 110, 10)).toBe(1 + 1.1);
  });
});

describe("journalToCsv", () => {
  it("header + baris, escape koma/kutip/baris baru, netralkan formula Excel, CRLF", () => {
    const csv = journalToCsv([
      e({ id: "a1", netPnl: 9_575, returnPct: 9.58, fees: 425, note: 'Breakout "kuat", volume naik\nlanjut' }),
      e({ id: "a2", symbol: "=HYPERLINK(1)", tag: "FOMO", netPnl: -50.5, returnPct: -0.5, note: "" }),
    ]);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(CSV_COLUMNS.join(","));
    expect(lines[0]).toBe("id,date,symbol,market,side,style,entryPrice,exitPrice,qty,fees,netPnl,returnPct,tag,note");
    expect(lines[1]).toBe('a1,2026-12-01,BBCA,IDX,LONG,SWING,1000,1100,100,425,9575,9.58,Sesuai Plan,"Breakout ""kuat"", volume naik\nlanjut"');
    expect(lines[2]).toBe("a2,2026-12-01,'=HYPERLINK(1),IDX,LONG,SWING,1000,1100,100,400,-50.5,-0.5,FOMO,");
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(journalToCsv([])).toBe(CSV_COLUMNS.join(",") + "\r\n");
  });
});

describe("replayTradesToJournal", () => {
  it("trade Bar Replay → entri jurnal dengan gaya dari timeframe dan sourceRef unik", () => {
    const t: BacktestTrade = { id: 1, entryTime: 1_790_000_000, exitTime: 1_790_086_400, entryIndex: 5, exitIndex: 6, entryPrice: 1_000, exitPrice: 1_050, qty: 300, grossPnl: 15_000, fees: 1_237.5, netPnl: 13_762.5, returnPct: 4.5806, exitReason: "TP", barsHeld: 2, stopLoss: 950, takeProfit: 1_050 };
    const [j] = replayTradesToJournal([t], { symbol: "BBCA", market: "IDX", interval: "5m" });
    expect(j).toMatchObject({ symbol: "BBCA", market: "IDX", side: "LONG", style: "SCALP", qty: 300, netPnl: 13_762.5, returnPct: 4.58, source: "replay", date: "2026-09-22" });
    expect(j.sourceRef).toContain("IDX:BBCA|5m|1790000000|1790086400");
    expect(replayTradesToJournal([t], { symbol: "BBCA", market: "IDX", interval: "1D" })[0].style).toBe("SWING");
  });
});
