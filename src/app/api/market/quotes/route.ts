import { NextResponse, type NextRequest } from "next/server";
import { MARKET_SCOPE_IDS, type MarketScopeId } from "@/data/mockMarketData";
import { getQuotes, parseExtraKeys } from "@/lib/market/quotesService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/market/quotes?scope=ALL|IDX|US|CRYPTO|COMMODITIES|FX|MACRO|BONDS[&extra=IDX:BREN,US:PLTR]
 * `extra`: maks. 30 ticker tambahan (favorit/aktif dari pencarian), divalidasi format per pasar.
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("scope") ?? "ALL").toUpperCase() as MarketScopeId;
  if (!MARKET_SCOPE_IDS.includes(raw)) {
    return NextResponse.json(
      { error: `scope tidak dikenal. Pilihan: ${MARKET_SCOPE_IDS.join(", ")}` },
      { status: 400 },
    );
  }
  const body = await getQuotes(raw, {}, parseExtraKeys(req.nextUrl.searchParams.get("extra")));
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
