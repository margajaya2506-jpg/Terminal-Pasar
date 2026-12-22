import { NextResponse, type NextRequest } from "next/server";
import { getNews, isNewsScope } from "@/lib/news/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/market/news?scope=IDX&symbol=BBCA&market=IDX — radar berita RSS + sentimen (cache 10 menit). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const scopeRaw = (p.get("scope") ?? "ALL").toUpperCase();
  if (!isNewsScope(scopeRaw)) return NextResponse.json({ error: "scope harus ALL, IDX, atau US." }, { status: 400 });
  const symbol = p.get("symbol");
  const body = await getNews(scopeRaw, symbol && /^[A-Za-z0-9.^=-]{1,15}$/.test(symbol) ? symbol : null, {}, p.get("market"));
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
