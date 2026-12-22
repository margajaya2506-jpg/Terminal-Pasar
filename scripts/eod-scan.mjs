#!/usr/bin/env node
/**
 * EOD screener massal Terminal Pasar.
 *   npm run scan:eod                     # scan seluruh universe IDX → public/data/eod-screener.json
 *   npm run scan:eod -- --limit 10       # hanya 10 saham pertama (uji cepat)
 *   npm run scan:eod -- --symbols BBCA,BBRI --out /tmp/eod.json
 *
 * Modul TypeScript (alias `@/`) dimuat lewat Vite `runnerImport` (Vite sudah terpasang sebagai dependency Vitest),
 * jadi tidak perlu dependency tambahan. Berjalan di Node 20+ (fetch bawaan).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const viteConfig = { configFile: false, root, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const load = async (rel) => (await runnerImport(path.join(root, rel), viteConfig)).module;

const { runEodScan } = await load("src/lib/eod/scan.ts");
const { IDX_UNIVERSE } = await load("src/data/idxUniverse.ts");

let symbols = arg("symbols") ? arg("symbols").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{4}$/.test(s)) : IDX_UNIVERSE;
const limit = Number(arg("limit"));
if (Number.isInteger(limit) && limit > 0) symbols = symbols.slice(0, limit);
const out = path.resolve(root, arg("out") ?? "public/data/eod-screener.json");

console.log(`EOD scan: ${symbols.length} saham IDX…`);
const started = Date.now();
const data = await runEodScan({ symbols, fetchImpl: (input, init) => fetch(input, init), log: (m) => console.log(`  ${m}`) });
console.log(`Selesai dalam ${((Date.now() - started) / 1000).toFixed(1)} dtk: ${data.totalSuccess}/${data.totalScanned} berhasil, mode IHSG ${data.marketRegime ?? "—"}.`);

if (data.totalSuccess === 0) {
  // Jangan menimpa hasil lama yang valid dengan file kosong (mis. Yahoo sedang memblokir).
  console.error("Tidak ada saham yang berhasil di-scan; file tidak diubah.");
  process.exit(1);
}
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data, null, 2) + "\n");
console.log(`Ditulis ke ${path.relative(root, out)}`);
