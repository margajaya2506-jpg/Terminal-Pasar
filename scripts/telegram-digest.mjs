#!/usr/bin/env node
/**
 * Laporan Pagi Terminal Pasar ke Telegram.
 *   npm run telegram:digest                 # baca public/data/eod-screener.json lalu kirim
 *   npm run telegram:digest -- --dry-run    # cetak pesan tanpa mengirim
 *   npm run telegram:digest -- --file /tmp/eod.json
 *
 * Butuh env TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID. Bila belum diatur, skrip mencetak pesan informatif dan keluar
 * dengan kode 0 (workflow tidak gagal merah). Modul TypeScript dimuat lewat Vite `runnerImport` (tanpa dependency baru).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes("--dry-run");

const viteConfig = { configFile: false, root, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const load = async (rel) => (await runnerImport(path.join(root, rel), viteConfig)).module;

const { parseEodScreener } = await load("src/lib/eod/schema.ts");
const { formatDailyDigest, sendTelegramMessage } = await load("src/lib/telegram/format.ts");

const file = path.resolve(root, arg("file") ?? "public/data/eod-screener.json");
let eod = null;
try {
  eod = parseEodScreener(JSON.parse(await readFile(file, "utf8")));
} catch (err) {
  console.log(`Tidak bisa membaca ${path.relative(root, file)}: ${err instanceof Error ? err.message : err}`);
}
const text = formatDailyDigest(eod);

if (dryRun) {
  console.log(text);
  process.exit(0);
}

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
if (!token || !chatId) {
  console.log("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID belum diatur. Laporan pagi tidak dikirim (lihat README: Bot Telegram).");
  process.exit(0);
}

try {
  await sendTelegramMessage(token, chatId, text);
  console.log(`Laporan pagi terkirim (${eod?.items.length ?? 0} saham di EOD).`);
} catch (err) {
  console.error(`Gagal mengirim ke Telegram: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
