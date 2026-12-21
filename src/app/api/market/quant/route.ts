import { NextResponse, type NextRequest } from "next/server";
import { getQuant } from "@/lib/market/quantService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/market/quant?m=IDX&s=BBCA — Quant Engine dari OHLC harian 1Y (cache 5 menit). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const market = p.get("m");
  const symbol = p.get("s");
  if (!market || !symbol) return NextResponse.json({ error: "Parameter m dan s wajib diisi." }, { status: 400 });
  const body = await getQuant(market, symbol);
  if (!body) return NextResponse.json({ error: `Simbol ${market}:${symbol} tidak terdaftar.` }, { status: 404 });
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
