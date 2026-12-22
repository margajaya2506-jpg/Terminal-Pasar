import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { scanSymbol } from "@/lib/eod/scan";
import { parseEodScreener, type EodScreenerData } from "@/lib/eod/schema";
import { getOhlc } from "@/lib/market/ohlcService";
import { handleTelegramWebhook } from "@/lib/telegram/webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** EOD terbaru: file statis dari origin yang sama (hasil deploy terakhir), lalu file lokal sebagai cadangan. */
async function loadEod(origin: string): Promise<EodScreenerData | null> {
  try {
    const res = await fetch(`${origin}/data/eod-screener.json`, { cache: "no-store" });
    if (res.ok) {
      const parsed = parseEodScreener(await res.json());
      if (parsed) return parsed;
    }
  } catch {
    /* lanjut ke file lokal */
  }
  try {
    const raw = await readFile(path.join(process.cwd(), "public", "data", "eod-screener.json"), "utf8");
    return parseEodScreener(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Quant live harian untuk simbol yang tidak ada di EOD (format sama dengan item EOD). */
async function liveCheck(symbol: string, eod: EodScreenerData | null) {
  const ohlc = await getOhlc({ market: "IDX", symbol, interval: "1D", range: "1Y" });
  if (!ohlc || ohlc.status !== "live" || ohlc.bars.length < 30) return null;
  return scanSymbol(symbol, ohlc.bars, { benchmarkBars: null, regime: eod?.marketRegime ?? null });
}

/** GET: status ringan (tanpa membocorkan token/secret). */
export async function GET() {
  return NextResponse.json({
    ok: true,
    tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    secretConfigured: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    commands: ["/start", "/help", "/pasar", "/top10", "/cek KODE"],
  });
}

/** POST /api/telegram/webhook — dipanggil Telegram (setWebhook). */
export async function POST(req: NextRequest) {
  let update: unknown = null;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  let eodCache: EodScreenerData | null | undefined;
  const getEod = async () => (eodCache !== undefined ? eodCache : (eodCache = await loadEod(req.nextUrl.origin)));
  const result = await handleTelegramWebhook(update, req.headers.get("x-telegram-bot-api-secret-token"), {
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  }, {
    loadEod: getEod,
    liveCheck: async (symbol) => liveCheck(symbol, await getEod()),
  });
  return NextResponse.json(result.body, { status: result.status });
}
