import { NextResponse, type NextRequest } from "next/server";
import { analyze, parseAnalyzeBody } from "@/lib/ai/analyst";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/ai/analyze — `{ mode: "asset", context }` atau `{ mode: "financials", text, symbol? }`.
 * Provider dari env var server (GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY); tanpa key → mode lokal.
 */
export async function POST(req: NextRequest) {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 64_000) return NextResponse.json({ error: "Body terlalu besar." }, { status: 413 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = parseAnalyzeBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const report = await analyze(parsed, {
    env: {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
      OPENAI_MODEL: process.env.OPENAI_MODEL,
      ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
      ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
    },
  });
  return NextResponse.json(report, { headers: { "cache-control": "no-store" } });
}
