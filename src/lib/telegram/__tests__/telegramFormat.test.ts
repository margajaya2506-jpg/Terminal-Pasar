import { describe, expect, it, vi } from "vitest";
import { EMPTY_EOD, type EodItem, type EodScreenerData } from "@/lib/eod/schema";
import {
  TELEGRAM_DISCLAIMER,
  TELEGRAM_MAX_LEN,
  clampMessage,
  escapeHtml,
  formatDailyDigest,
  formatHelp,
  formatMarket,
  formatStockCheck,
  formatTop10,
  normalizeIdxCode,
  parseCommand,
  replyForText,
  sendTelegramMessage,
} from "../format";
import { handleTelegramWebhook, safeEqual } from "../webhook";

const item = (symbol: string, p: Partial<EodItem> = {}): EodItem => ({
  symbol,
  close: 1_000,
  changePct: 0,
  volume: 1e7,
  grade: "B",
  score: 60,
  bias: "LONG",
  pattern: "VCP",
  mlWinProb: 0.55,
  decisionStatus: "TUNGGU",
  moneyFlowStatus: "NETRAL",
  cmf20: 0.01,
  relVol: 1,
  comboScore: 2,
  comboLabel: "PARSIAL",
  excessReturn20Pct: 0.5,
  avgDailyTurnover: 1e10,
  hasRecentAraArb: false,
  entry: 1_000,
  stopLoss: 960,
  target1: 1_080,
  ...p,
});

const EOD: EodScreenerData = {
  ...EMPTY_EOD,
  generatedAt: "2026-12-22T10:20:00.000Z",
  marketRegime: "NORMAL",
  benchmarkReturn20Pct: 1.25,
  totalScanned: 96,
  totalSuccess: 12,
  items: [
    item("CUAN", { close: 12_000, changePct: 5.1, score: 88, grade: "A+", decisionStatus: "LAYAK", moneyFlowStatus: "AKUMULASI", comboScore: 4, comboLabel: "COMBO 4/4" }),
    item("PTRO", { close: 4_100, changePct: 1, score: 72, decisionStatus: "LAYAK", moneyFlowStatus: "AKUMULASI", comboScore: 3, comboLabel: "COMBO 3/4" }),
    item("BBCA", { close: 9_850, changePct: -0.5, score: 65, decisionStatus: "LAYAK", name: "Bank Central Asia Tbk", entry: 9_850, stopLoss: 9_550, target1: 10_475, cmf20: 0.08 }),
    item("TPIA", { changePct: -2, decisionStatus: "HINDARI", moneyFlowStatus: "DISTRIBUSI", comboScore: 0, comboLabel: "LEMAH" }),
    ...Array.from({ length: 8 }, (_, i) => item(`AA${String.fromCharCode(65 + i)}A`, { score: 50 + i, comboScore: 1 })),
  ],
};

describe("laporan pagi", () => {
  it("mode pasar, top LAYAK, top AKUMULASI/COMBO 4/4, stempel, disclaimer", () => {
    const t = formatDailyDigest(EOD);
    expect(t).toContain("<b>Terminal Pasar · Laporan Pagi</b>");
    expect(t).toContain("EOD Scan · 22 Des 2026");
    expect(t).toContain("Mode Pasar IHSG: <b>🟢 NORMAL</b> · IHSG 20 hari +1,3%");
    expect(t).toContain("✅ <b>Top LAYAK</b> (3 saham)");
    expect(t).toMatch(/1\. <b>CUAN<\/b> 12\.000 \(\+5,1%\) · skor 88 · COMBO 4\/4 · 💰/);
    const strong = t.slice(t.indexOf("Top AKUMULASI"));
    expect(strong).toContain("CUAN");
    expect(strong).toContain("PTRO");
    expect(strong).not.toContain("TPIA");
    expect(t).toContain("Discan 12/96 saham.");
    expect(t.endsWith(TELEGRAM_DISCLAIMER)).toBe(true);
  });
  it("EOD kosong → pesan jujur", () => {
    expect(formatDailyDigest(EMPTY_EOD)).toContain("Data EOD belum tersedia");
    expect(formatDailyDigest(null)).toContain(TELEGRAM_DISCLAIMER);
  });
});

describe("/top10, /pasar, /cek", () => {
  it("/top10: 10 baris urut combo lalu skor, ikon status", () => {
    const t = formatTop10(EOD);
    const rows = t.split("\n").filter((l) => /^\d+\. /.test(l));
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatch(/^1\. <b>CUAN<\/b>.*✅$/);
    expect(rows[1]).toMatch(/^2\. <b>PTRO<\/b>/);
    expect(t).not.toContain("TPIA"); // skor/combo paling rendah
  });
  it("/pasar: sebaran naik/turun, status, aliran uang, combo", () => {
    const t = formatMarket(EOD);
    expect(t).toContain("Naik 2 · Turun 2 · Datar 8");
    expect(t).toContain("✅ LAYAK 3 · ⏳ TUNGGU 8 · ⛔ HINDARI 1");
    expect(t).toContain("💰 Akumulasi 2 · 📉 Distribusi 1");
    expect(t).toContain("🎯 COMBO 4/4 1 · COMBO 3/4 1");
  });
  it("/cek: harga, status, aliran uang, combo, Entry/SL/TP1, risiko %, R:R", () => {
    const t = formatStockCheck("bbca", EOD.items[2], { source: "eod", stamp: "EOD Scan · 22 Des 2026" });
    expect(t).toContain("🔎 <b>BBCA</b> · Bank Central Asia Tbk");
    expect(t).toContain("Harga 9.850 (−0,5%)");
    expect(t).toContain("Status: ✅ <b>LAYAK</b>");
    expect(t).toContain("Aliran Uang: <b>NETRAL</b> (CMF20 0,08)");
    expect(t).toContain("Combo 4-Way: <b>PARSIAL</b>");
    expect(t).toContain("Entry <b>9.850</b> · SL 9.550 · TP1 10.475");
    expect(t).toContain("Risiko 3,0% · R:R 1:2,08");
    expect(t).toContain("<i>Sumber: EOD Scan · 22 Des 2026</i>");
    expect(formatStockCheck("ZZZZ", null)).toContain("Data belum tersedia");
  });
  it("escape HTML dari data", () => {
    expect(escapeHtml("<b>&</b>")).toBe("&lt;b&gt;&amp;&lt;/b&gt;");
    expect(formatStockCheck("ABCD", item("ABCD", { name: "PT <Script> & Co" }))).toContain("PT &lt;Script&gt; &amp; Co");
  });
  it("batas panjang pesan", () => {
    expect(clampMessage("x".repeat(5000))).toHaveLength(TELEGRAM_MAX_LEN);
    expect(clampMessage("pendek")).toBe("pendek");
  });
});

describe("perintah bot", () => {
  it("parseCommand & normalizeIdxCode", () => {
    expect(parseCommand("/cek bbca")).toEqual({ command: "cek", args: ["BBCA"] });
    expect(parseCommand("/CEK@TerminalPasarBot  bbri.jk ")).toEqual({ command: "cek", args: ["BBRI.JK"] });
    expect(parseCommand("halo")).toBeNull();
    expect(normalizeIdxCode("BBRI.JK")).toBe("BBRI");
    expect(normalizeIdxCode("BBRI1")).toBeNull();
  });
  it("replyForText: /start, /help, /pasar, /top10, /cek dari EOD, fallback live, kode salah, tidak dikenal", async () => {
    const liveCheck = vi.fn(async (s: string) => (s === "ADRO" ? item("ADRO", { decisionStatus: "HINDARI" }) : null));
    expect(await replyForText("/start", { eod: EOD })).toBe(formatHelp());
    expect(await replyForText("/help", { eod: EOD })).toContain("/cek KODE");
    expect(await replyForText("/pasar", { eod: EOD })).toContain("Kondisi Pasar");
    expect(await replyForText("/top10", { eod: EOD })).toContain("Top 10");
    expect(await replyForText("/cek bbca", { eod: EOD, liveCheck })).toContain("Sumber: EOD Scan · 22 Des 2026");
    expect(liveCheck).not.toHaveBeenCalled();
    const live = await replyForText("/cek ADRO", { eod: EOD, liveCheck });
    expect(live).toContain("Sumber: Quant live (harian)");
    expect(live).toContain("⛔ <b>HINDARI</b>");
    expect(await replyForText("/cek ZZZZ", { eod: EOD, liveCheck })).toContain("Data belum tersedia");
    expect(await replyForText("/cek", { eod: EOD })).toContain("Format: /cek KODE");
    expect(await replyForText("/foo", { eod: EOD })).toContain("Perintah tidak dikenal");
    expect(await replyForText("bukan perintah", { eod: EOD })).toBeNull();
  });
});

describe("webhook", () => {
  const update = (text: string) => ({ update_id: 1, message: { chat: { id: 42 }, text } });
  const loadEod = async () => EOD;

  it("secret: header wajib cocok bila TELEGRAM_WEBHOOK_SECRET diisi", async () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    const bad = await handleTelegramWebhook(update("/pasar"), "salah", { TELEGRAM_WEBHOOK_SECRET: "rahasia" }, { loadEod });
    expect(bad.status).toBe(401);
    const missing = await handleTelegramWebhook(update("/pasar"), null, { TELEGRAM_WEBHOOK_SECRET: "rahasia" }, { loadEod });
    expect(missing.status).toBe(401);
    const ok = await handleTelegramWebhook(update("/pasar"), "rahasia", { TELEGRAM_WEBHOOK_SECRET: "rahasia" }, { loadEod });
    expect(ok.status).toBe(200);
  });

  it("tanpa token: JSON status ramah berisi balasan, tidak mengirim", async () => {
    const fetchImpl = vi.fn();
    const r = await handleTelegramWebhook(update("/top10"), null, {}, { loadEod, fetchImpl });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, sent: false });
    expect(String(r.body.status)).toContain("TELEGRAM_BOT_TOKEN belum diatur");
    expect(String(r.body.reply)).toContain("Top 10");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("dengan token: sendMessage HTML ke chat pengirim; gagal kirim tetap 200", async () => {
    const fetchImpl = vi.fn(async (_u: string, _i?: RequestInit) => new Response("{}"));
    const r = await handleTelegramWebhook(update("/cek BBCA"), null, { TELEGRAM_BOT_TOKEN: "123:ABC" }, { loadEod, fetchImpl });
    expect(r.body).toEqual({ ok: true, sent: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123:ABC/sendMessage");
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ chat_id: 42, parse_mode: "HTML", disable_web_page_preview: true });
    expect(body.text).toContain("<b>BBCA</b>");

    const failing = vi.fn(async () => new Response("no", { status: 403 }));
    const r2 = await handleTelegramWebhook(update("/pasar"), null, { TELEGRAM_BOT_TOKEN: "t" }, { loadEod, fetchImpl: failing });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ ok: false, sent: false, error: "Telegram HTTP 403" });
  });

  it("update tanpa teks / bukan perintah diabaikan; EOD gagal dimuat tetap aman", async () => {
    expect((await handleTelegramWebhook({ update_id: 2 }, null, {}, { loadEod })).body).toEqual({ ok: true, ignored: true });
    expect((await handleTelegramWebhook(update("halo"), null, {}, { loadEod })).body).toEqual({ ok: true, ignored: true });
    const r = await handleTelegramWebhook(update("/pasar"), null, {}, { loadEod: async () => { throw new Error("x"); } });
    expect(String(r.body.reply)).toContain("Data EOD belum tersedia");
  });

  it("sendTelegramMessage melempar bila HTTP gagal", async () => {
    await expect(sendTelegramMessage("t", 1, "hi", async () => new Response("", { status: 500 }))).rejects.toThrow("Telegram HTTP 500");
  });
});
