import { NextResponse } from "next/server";
import { getMacro } from "@/lib/market/macroService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/market/macro — bond yields, ekonomi global, earnings/IPO, economic calendar (cache 15 menit). */
export async function GET() {
  const body = await getMacro();
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}
