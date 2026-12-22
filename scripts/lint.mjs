#!/usr/bin/env node
/**
 * Lint tanpa dependensi tambahan (proyek ini tidak memasang ESLint).
 * 1) TypeScript strict + larangan variabel/parameter tak terpakai.
 * 2) Aturan teks sederhana untuk `src/` dan `scripts/`:
 *    - tidak ada `debugger`, `console.log`, atau `.only(` (test yang tertinggal);
 *    - setiap `target="_blank"` wajib disertai `rel="noopener noreferrer"`;
 *    - tidak ada pola kunci API / token bot yang tertulis di kode.
 * Keluar dengan kode 1 bila ada pelanggaran.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
let problems = 0;

const tsc = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--noUnusedLocals", "--noUnusedParameters"], { cwd: root, stdio: "inherit" });
if (tsc.status !== 0) problems++;

const RULES = [
  { re: /\bdebugger\b/, msg: "hapus `debugger`" },
  { re: /\bconsole\.log\(/, msg: "hapus `console.log` (pakai console.info/warn bila memang perlu)", skip: (f) => f.startsWith("scripts/") },
  { re: /\b(?:describe|it|test)\.only\(/, msg: "test `.only(` tertinggal" },
  { re: /target="_blank"(?![^>]*rel="noopener noreferrer")/, msg: 'target="_blank" wajib rel="noopener noreferrer"' },
  { re: /\bsk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|\b\d{8,10}:AA[0-9A-Za-z_-]{30,}/, msg: "pola kunci API / token tertulis di kode" },
];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

const self = relative(root, fileURLToPath(import.meta.url));
for (const file of [...walk(join(root, "src")), ...walk(join(root, "scripts"))]) {
  const rel = relative(root, file);
  if (rel === self) continue;
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const rule of RULES) {
      if (rule.skip?.(rel)) continue;
      if (rule.re.test(line)) {
        console.error(`${rel}:${i + 1}  ${rule.msg}`);
        problems++;
      }
    }
  });
}

if (problems > 0) {
  console.error(`\nlint: ${problems} masalah`);
  process.exit(1);
}
console.info("lint: 0 masalah (tsc strict + aturan teks)");
