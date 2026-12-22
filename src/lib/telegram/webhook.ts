/**
 * Logika webhook Telegram yang bisa diuji: verifikasi secret, ambil teks pesan, susun balasan, kirim bila token ada.
 */
import type { EodItem, EodScreenerData } from "@/lib/eod/schema";
import { replyForText, sendTelegramMessage } from "./format";

export interface TelegramUpdate {
  update_id?: number;
  message?: { chat?: { id?: number | string }; text?: string };
  edited_message?: { chat?: { id?: number | string }; text?: string };
}

export interface WebhookEnv {
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
}

/** Bandingkan string dengan waktu konstan (panjang dibandingkan terpisah). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function handleTelegramWebhook(
  update: unknown,
  headerSecret: string | null,
  env: WebhookEnv,
  deps: { loadEod: () => Promise<EodScreenerData | null>; liveCheck?: (symbol: string) => Promise<EodItem | null>; fetchImpl?: (input: string, init?: RequestInit) => Promise<Response> },
): Promise<WebhookResult> {
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (secret && !safeEqual(headerSecret ?? "", secret)) return { status: 401, body: { ok: false, error: "Secret token tidak cocok." } };
  const u = (update ?? {}) as TelegramUpdate;
  const msg = u.message ?? u.edited_message;
  const text = typeof msg?.text === "string" ? msg.text.slice(0, 200) : null;
  const chatId = msg?.chat?.id;
  if (!text || chatId === undefined || chatId === null) return { status: 200, body: { ok: true, ignored: true } };
  const eod = await deps.loadEod().catch(() => null);
  const reply = await replyForText(text, { eod, liveCheck: deps.liveCheck });
  if (!reply) return { status: 200, body: { ok: true, ignored: true } };
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { status: 200, body: { ok: true, sent: false, status: "TELEGRAM_BOT_TOKEN belum diatur; balasan tidak dikirim.", reply } };
  }
  try {
    await sendTelegramMessage(token, chatId, reply, deps.fetchImpl);
    return { status: 200, body: { ok: true, sent: true } };
  } catch (err) {
    // Telegram mengulang webhook bila status bukan 2xx; balas 200 agar tidak terjadi badai ulang.
    return { status: 200, body: { ok: false, sent: false, error: err instanceof Error ? err.message.slice(0, 80) : "gagal kirim" } };
  }
}
