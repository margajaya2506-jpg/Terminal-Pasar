import { NextResponse, type NextRequest } from "next/server";
import { SEARCH_CATEGORY_IDS, searchSymbols, type SearchCategory } from "@/lib/market/searchService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/market/search?q=<query>&category=ALL|IDX|US|CRYPTO|MACRO
 * Registry bawaan + Yahoo autocomplete + pair spot USDT Binance (timeout 5 dtk, cache 5 mnt).
 * Provider yang gagal tidak membuat 500: hasil registry tetap dikembalikan.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const category = (p.get("category") ?? "ALL").toUpperCase() as SearchCategory;
  if (!SEARCH_CATEGORY_IDS.includes(category)) {
    return NextResponse.json({ error: `category tidak dikenal. Pilihan: ${SEARCH_CATEGORY_IDS.join(", ")}` }, { status: 400 });
  }
  const body = await searchSymbols(p.get("q") ?? "", category);
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
