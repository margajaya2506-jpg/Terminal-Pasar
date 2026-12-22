/** Ringkasan status sumber berita untuk badge "X/Y sumber" dan tooltip-nya. Pure TypeScript. */

export interface NewsSourceStatus {
  name: string;
  ok: boolean;
}

export interface NewsSourceSummary {
  ok: number;
  total: number;
  okNames: string[];
  failedNames: string[];
  /** Teks tooltip, mis. "Berhasil: CNBC Indonesia · Market\nGagal: Kontan · Investasi". */
  title: string;
}

export function summarizeNewsSources(sources: readonly NewsSourceStatus[], sourcesFailed?: readonly string[] | null): NewsSourceSummary {
  const okNames = sources.filter((s) => s.ok).map((s) => s.name);
  const failedNames = sourcesFailed && sourcesFailed.length ? [...sourcesFailed] : sources.filter((s) => !s.ok).map((s) => s.name);
  const lines = [
    okNames.length ? `Berhasil: ${okNames.join(", ")}` : "Berhasil: belum ada",
    failedNames.length ? `Gagal: ${failedNames.join(", ")}` : "Semua sumber berhasil dimuat",
  ];
  return { ok: okNames.length, total: sources.length, okNames, failedNames, title: lines.join("\n") };
}
