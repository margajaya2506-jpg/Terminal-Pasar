import { NextResponse, type NextRequest } from "next/server";
import { CHART_INTERVALS, OHLC_RANGES, type ChartInterval, type OhlcRange } from "@/data/mockMarketData";
import { getOhlc } from "@/lib/market/ohlcService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/market/ohlc?m=IDX&s=BBCA&iv=1D&range=6M */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const market = p.get("m");
  const symbol = p.get("s");
  const interval = (p.get("iv") ?? "1D") as ChartInterval;
  const range = (p.get("range") ?? "6M").toUpperCase() as OhlcRange;

  if (!market || !symbol) {
    return NextResponse.json({ error: "Parameter m dan s wajib diisi." }, { status: 400 });
  }
  if (!CHART_INTERVALS.includes(interval)) {
    return NextResponse.json({ error: `iv tidak dikenal. Pilihan: ${CHART_INTERVALS.join(", ")}` }, { status: 400 });
  }
  if (!OHLC_RANGES.includes(range)) {
    return NextResponse.json({ error: `range tidak dikenal. Pilihan: ${OHLC_RANGES.join(", ")}` }, { status: 400 });
  }

  const body = await getOhlc({ market, symbol, interval, range });
  if (!body) {
    return NextResponse.json({ error: "Simbol tidak dikenal atau formatnya tidak valid." }, { status: 404 });
  }
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
