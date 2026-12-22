import { NextResponse, type NextRequest } from "next/server";
import { getFundamentals } from "@/lib/market/fundamentals";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/market/fundamentals?market=IDX&symbol=BBCA — dividen, split, dan rasio fundamental (cache 6 jam). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const market = p.get("market") ?? p.get("m");
  const symbol = p.get("symbol") ?? p.get("s");
  if (!market || !symbol) return NextResponse.json({ error: "Parameter market dan symbol wajib diisi." }, { status: 400 });
  const body = await getFundamentals(market, symbol);
  if (!body) return NextResponse.json({ error: "Data fundamental hanya tersedia untuk saham IDX dan US yang dikenal." }, { status: 404 });
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
