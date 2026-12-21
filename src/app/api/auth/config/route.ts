import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/config — provider login yang tersedia (nama sengaja tidak bentrok dengan route Auth.js).
 * Google dianggap terkonfigurasi bila GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET terisi (lihat README).
 * Nilai rahasia tidak pernah dikirim ke client.
 */
export function GET() {
  const google = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return NextResponse.json({ local: true, google }, { headers: { "cache-control": "no-store" } });
}
