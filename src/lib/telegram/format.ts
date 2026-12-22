/**
 * Format pesan Telegram (parse_mode HTML) untuk Laporan Pagi/EOD dan perintah bot `/cek`, `/top10`, `/pasar`.
 * Murni: tidak mengirim apa pun. Semua teks dinamis di-escape agar aman untuk HTML Telegram.
 */
import type { EodItem, EodScreenerData } from "@/lib/eod/schema";
import { eodStampLabel } from "@/lib/eod/schema";

export const TELEGRAM_DISCLAIMER = "⚠️ Edukatif, bukan rekomendasi beli/jual. Data EOD bisa tertunda; kelola risiko Anda sendiri.";
export const TELEGRAM_MAX_LEN = 4096;

const REGIME_TEXT: Record<string, string> = { NORMAL: "🟢 NORMAL", CAUTIOUS: "🟡 CAUTIOUS", BEARISH: "🟠 BEARISH", CRASH: "🔴 CRASH" };
const DECISION_ICON: Record<string, string> = { LAYAK: "✅", TUNGGU: "⏳", HINDARI: "⛔" };

/** Escape karakter khusus HTML Telegram. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const nf = (v: number, d = 0) => v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), d)}%`;
const price = (v: number) => nf(v, v < 100 && v % 1 !== 0 ? 2 : 0);

/** Potong agar tidak melebihi batas 4096 karakter Telegram. */
export function clampMessage(text: string, max = TELEGRAM_MAX_LEN): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function itemLine(it: EodItem, rank?: number): string {
  const combo = it.comboScore >= 3 ? ` · COMBO ${it.comboScore}/4` : "";
  const flow = it.moneyFlowStatus === "AKUMULASI" ? " · 💰" : it.moneyFlowStatus === "DISTRIBUSI" ? " · 📉" : "";
  return `${rank ? `${rank}. ` : "• "}<b>${escapeHtml(it.symbol)}</b> ${price(it.close)} (${signed(it.changePct)}) · skor ${it.score}${combo}${flow}`;
}

const byStrength = (a: EodItem, b: EodItem) => b.comboScore - a.comboScore || b.score - a.score;

function header(eod: EodScreenerData, title: string): string[] {
  const regime = eod.marketRegime ? (REGIME_TEXT[eod.marketRegime] ?? eod.marketRegime) : "—";
  const bench = eod.benchmarkReturn20Pct === null ? "" : ` · IHSG 20 hari ${signed(eod.benchmarkReturn20Pct)}`;
  return [`📊 <b>Terminal Pasar · ${escapeHtml(title)}</b>`, escapeHtml(eodStampLabel(eod.generatedAt) ?? "EOD Scan"), `Mode Pasar IHSG: <b>${escapeHtml(regime)}</b>${escapeHtml(bench)}`];
}

const EMPTY_TEXT = "Data EOD belum tersedia. Scan harian berjalan setelah bursa tutup (17:15 WIB).";

/** Laporan pagi: mode pasar, top LAYAK, top AKUMULASI / COMBO 4/4, dan disclaimer. */
export function formatDailyDigest(eod: EodScreenerData | null, topN = 5): string {
  if (!eod || eod.items.length === 0) return [`📊 <b>Terminal Pasar · Laporan Pagi</b>`, EMPTY_TEXT, "", TELEGRAM_DISCLAIMER].join("\n");
  const layak = eod.items.filter((i) => i.decisionStatus === "LAYAK").sort(byStrength).slice(0, topN);
  const strong = eod.items
    .filter((i) => i.moneyFlowStatus === "AKUMULASI" || i.comboScore === 4)
    .sort(byStrength)
    .slice(0, topN);
  const lines = [...header(eod, "Laporan Pagi"), ""];
  lines.push(`✅ <b>Top LAYAK</b> (${eod.items.filter((i) => i.decisionStatus === "LAYAK").length} saham)`);
  lines.push(...(layak.length ? layak.map((it, i) => itemLine(it, i + 1)) : ["Belum ada saham berstatus LAYAK."]));
  lines.push("", "💰 <b>Top AKUMULASI / COMBO 4/4</b>");
  lines.push(...(strong.length ? strong.map((it, i) => itemLine(it, i + 1)) : ["Belum ada sinyal akumulasi kuat."]));
  lines.push("", `Discan ${eod.totalSuccess}/${eod.totalScanned} saham.`, "Ketik /cek KODE untuk detail, /top10 untuk peringkat.", "", TELEGRAM_DISCLAIMER);
  return clampMessage(lines.join("\n"));
}

/** `/top10`: 10 saham terkuat (combo lalu skor). */
export function formatTop10(eod: EodScreenerData | null): string {
  if (!eod || eod.items.length === 0) return [`📊 <b>Top 10</b>`, EMPTY_TEXT].join("\n");
  const top = [...eod.items].sort(byStrength).slice(0, 10);
  return clampMessage([...header(eod, "Top 10"), "", ...top.map((it, i) => `${itemLine(it, i + 1)} ${DECISION_ICON[it.decisionStatus] ?? ""}`.trimEnd()), "", TELEGRAM_DISCLAIMER].join("\n"));
}

/** `/pasar`: mode pasar + sebaran status keputusan & aliran uang. */
export function formatMarket(eod: EodScreenerData | null): string {
  if (!eod || eod.items.length === 0) return [`📊 <b>Kondisi Pasar</b>`, EMPTY_TEXT].join("\n");
  const count = (f: (i: EodItem) => boolean) => eod.items.filter(f).length;
  const up = count((i) => i.changePct > 0);
  const down = count((i) => i.changePct < 0);
  return clampMessage(
    [
      ...header(eod, "Kondisi Pasar"),
      "",
      `Naik ${up} · Turun ${down} · Datar ${eod.items.length - up - down}`,
      `✅ LAYAK ${count((i) => i.decisionStatus === "LAYAK")} · ⏳ TUNGGU ${count((i) => i.decisionStatus === "TUNGGU")} · ⛔ HINDARI ${count((i) => i.decisionStatus === "HINDARI")}`,
      `💰 Akumulasi ${count((i) => i.moneyFlowStatus === "AKUMULASI")} · 📉 Distribusi ${count((i) => i.moneyFlowStatus === "DISTRIBUSI")}`,
      `🎯 COMBO 4/4 ${count((i) => i.comboScore === 4)} · COMBO 3/4 ${count((i) => i.comboScore === 3)}`,
      "",
      TELEGRAM_DISCLAIMER,
    ].join("\n"),
  );
}

/** `/cek KODE`: harga, status, aliran uang, combo, Entry/SL/TP1, risiko %, R:R. */
export function formatStockCheck(symbol: string, item: EodItem | null, opts: { source?: "eod" | "live"; stamp?: string | null } = {}): string {
  const sym = escapeHtml(symbol.toUpperCase());
  if (!item) return `🔎 <b>${sym}</b>\nData belum tersedia: kode tidak ada di EOD scan dan histori harga belum cukup.\n\n${TELEGRAM_DISCLAIMER}`;
  const risk = item.entry > 0 ? Math.abs(item.entry - item.stopLoss) / item.entry : 0;
  const rr = Math.abs(item.entry - item.stopLoss) > 0 ? Math.abs(item.target1 - item.entry) / Math.abs(item.entry - item.stopLoss) : 0;
  const src = opts.source === "live" ? "Quant live (harian)" : (opts.stamp ?? "EOD Scan");
  return clampMessage(
    [
      `🔎 <b>${sym}</b>${item.name ? ` · ${escapeHtml(item.name)}` : ""}`,
      `Harga ${price(item.close)} (${signed(item.changePct)})`,
      `Status: ${DECISION_ICON[item.decisionStatus] ?? ""} <b>${item.decisionStatus}</b>${item.hasRecentAraArb ? " · ARA/ARB baru-baru ini" : ""}`,
      `Aliran Uang: <b>${item.moneyFlowStatus ?? "—"}</b>${item.cmf20 !== null ? ` (CMF20 ${nf(item.cmf20, 2)})` : ""}`,
      `Combo 4-Way: <b>${escapeHtml(item.comboLabel || `${item.comboScore}/4`)}</b>`,
      `Skor ${item.score} · grade ${escapeHtml(item.grade)} · ${item.bias} · ${escapeHtml(item.pattern)}`,
      "",
      `Entry <b>${price(item.entry)}</b> · SL ${price(item.stopLoss)} · TP1 ${price(item.target1)}`,
      `Risiko ${nf(risk * 100, 1)}% · R:R 1:${nf(rr, 2)}`,
      `<i>Sumber: ${escapeHtml(src)}</i>`,
      "",
      TELEGRAM_DISCLAIMER,
    ].join("\n"),
  );
}

export function formatHelp(): string {
  return [
    "🤖 <b>Bot Terminal Pasar</b>",
    "/pasar — mode pasar IHSG & sebaran sinyal",
    "/top10 — 10 saham terkuat dari EOD scan",
    "/cek KODE — detail satu saham, mis. /cek BBCA",
    "/help — daftar perintah",
    "",
    TELEGRAM_DISCLAIMER,
  ].join("\n");
}

/** Pecah teks perintah: `/cek@NamaBot bbca` → `{ command: "cek", args: ["BBCA"] }`. `null` bila bukan perintah. */
export function parseCommand(text: string | null | undefined): { command: string; args: string[] } | null {
  const m = /^\/([a-zA-Z0-9_]{1,32})(?:@[A-Za-z0-9_]{3,64})?(?:\s+([\s\S]*))?$/.exec((text ?? "").trim());
  if (!m) return null;
  const args = (m[2] ?? "").split(/\s+/).filter(Boolean).slice(0, 5).map((a) => a.toUpperCase());
  return { command: m[1].toLowerCase(), args };
}

/** Kode saham IDX yang valid untuk /cek (4 huruf, opsional `.JK`). */
export function normalizeIdxCode(raw: string | undefined): string | null {
  const s = (raw ?? "").toUpperCase().replace(/\.JK$/, "");
  return /^[A-Z]{4}$/.test(s) ? s : null;
}

export interface TelegramDeps {
  eod: EodScreenerData | null;
  /** Fallback quant live bila simbol tidak ada di EOD. */
  liveCheck?: (symbol: string) => Promise<EodItem | null>;
}

/** Balasan teks untuk satu pesan; `null` bila bukan perintah yang dikenali. */
export async function replyForText(text: string | null | undefined, deps: TelegramDeps): Promise<string | null> {
  const cmd = parseCommand(text);
  if (!cmd) return null;
  switch (cmd.command) {
    case "start":
    case "help":
      return formatHelp();
    case "pasar":
      return formatMarket(deps.eod);
    case "top10":
      return formatTop10(deps.eod);
    case "cek": {
      const code = normalizeIdxCode(cmd.args[0]);
      if (!code) return "Format: /cek KODE (4 huruf saham BEI), mis. /cek BBCA";
      const fromEod = deps.eod?.items.find((i) => i.symbol === code) ?? null;
      if (fromEod) return formatStockCheck(code, fromEod, { source: "eod", stamp: eodStampLabel(deps.eod?.generatedAt ?? null) });
      const live = deps.liveCheck ? await deps.liveCheck(code).catch(() => null) : null;
      return formatStockCheck(code, live, { source: "live" });
    }
    default:
      return "Perintah tidak dikenal. Ketik /help untuk daftar perintah.";
  }
}

/** Kirim pesan ke Telegram Bot API (dipakai webhook & skrip). Melempar bila HTTP gagal. */
export async function sendTelegramMessage(token: string, chatId: string | number, text: string, fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = fetch): Promise<void> {
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: clampMessage(text), parse_mode: "HTML", disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
}
