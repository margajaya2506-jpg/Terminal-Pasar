/** Daftar singkat simbol yang gagal di poll terakhir, untuk tooltip indikator LIVE. Pure TypeScript. */

export const FAILED_SYMBOLS_PREVIEW = 5;

/** Ambil kode simbol dari key "MARKET:SYMBOL" (tanpa duplikat, urutan dipertahankan). */
export function failedSymbolCodes(keys: readonly string[]): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const code = (k.includes(":") ? k.slice(k.indexOf(":") + 1) : k).trim();
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/** "3 simbol gagal diambil di poll terakhir: BBCA, TLKM, BTCUSDT" (maks. 5 kode, sisanya "+N lainnya"). */
export function describeFailedSymbols(keys: readonly string[], max = FAILED_SYMBOLS_PREVIEW): string | null {
  const codes = failedSymbolCodes(keys);
  if (codes.length === 0) return null;
  const shown = codes.slice(0, max).join(", ");
  const rest = codes.length - Math.min(codes.length, max);
  return `${codes.length} simbol gagal diambil di poll terakhir: ${shown}${rest > 0 ? ` +${rest} lainnya` : ""}`;
}
