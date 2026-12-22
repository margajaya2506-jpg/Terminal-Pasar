/**
 * Skor sentimen berita finansial (Indonesia + Inggris) berbasis leksikon + pencocokan ticker yang aman.
 * Sederhana dan transparan: setiap kata/frasa yang cocok dilaporkan, negasi ("tidak", "not", …) membalik tanda.
 */

export type NewsSentiment = "POSITIF" | "NETRAL" | "NEGATIF";

export interface SentimentResult {
  label: NewsSentiment;
  score: number;
  positives: string[];
  negatives: string[];
}

/** Frasa → bobot. Frasa multi-kata dicek lebih dulu agar tidak dihitung dua kali. */
export const POSITIVE_TERMS: Record<string, number> = {
  // Indonesia
  "laba naik": 2, "laba melonjak": 2, "laba tumbuh": 2, "laba bersih naik": 2, "rekor tertinggi": 2, "cetak rekor": 2,
  "dividen jumbo": 2, "buyback": 1.5, "beli kembali saham": 1.5, "kontrak baru": 1.5, "akuisisi": 1, "ekspansi": 1,
  menguat: 1, melonjak: 1.5, meroket: 1.5, naik: 1, tumbuh: 1, positif: 1, untung: 1, surplus: 1, rebound: 1,
  "net buy": 1.5, "beli bersih": 1.5, akumulasi: 1, optimistis: 1, optimis: 1, "upgrade": 1.5, "target harga naik": 2,
  dividen: 0.5, ara: 1, "auto reject atas": 1, bullish: 1.5, hijau: 0.5, pulih: 1, membaik: 1,
  // English
  surge: 1.5, surges: 1.5, soar: 1.5, soars: 1.5, rally: 1, rallies: 1, gain: 1, gains: 1, jump: 1, jumps: 1,
  beat: 1.5, beats: 1.5, "record high": 2, "raises guidance": 2, upgraded: 1.5, profit: 1, growth: 1,
  outperform: 1.5, strong: 1, rises: 1, rise: 1, higher: 0.5,
};

export const NEGATIVE_TERMS: Record<string, number> = {
  // Indonesia
  "laba turun": 2, "laba anjlok": 2, "rugi bersih": 2, "gagal bayar": 2.5, "suspensi saham": 2, "disuspensi": 2,
  "net sell": 1.5, "jual bersih": 1.5, "auto reject bawah": 1.5, arb: 1.5, "target harga turun": 2, downgrade: 1.5,
  melemah: 1, anjlok: 1.5, ambruk: 1.5, merosot: 1.5, turun: 1, rugi: 1.5, defisit: 1, negatif: 1, tertekan: 1,
  koreksi: 1, distribusi: 1, pailit: 2.5, pkpu: 2, delisting: 2.5, gugatan: 1, denda: 1, bearish: 1.5, merah: 0.5,
  // English
  plunge: 1.5, plunges: 1.5, slump: 1.5, slumps: 1.5, tumble: 1.5, tumbles: 1.5, fall: 1, falls: 1, drop: 1, drops: 1,
  miss: 1.5, misses: 1.5, "cuts guidance": 2, downgraded: 1.5, loss: 1, losses: 1, weak: 1, lawsuit: 1, default: 2,
  bankruptcy: 2.5, selloff: 1.5, "sell-off": 1.5, lower: 0.5, declines: 1, decline: 1,
};

const NEGATIONS = new Set(["tidak", "tak", "belum", "bukan", "gagal", "not", "no", "never", "without"]);

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Skor sentimen: Σ bobot positif − Σ bobot negatif; POSITIF ≥ 1, NEGATIF ≤ −1. */
export function scoreSentiment(text: string): SentimentResult {
  const words = normalize(text).split(" ").filter(Boolean);
  const used = new Array<boolean>(words.length).fill(false);
  const positives: string[] = [];
  const negatives: string[] = [];
  let score = 0;
  const lexicon: [string, number, 1 | -1][] = [
    ...Object.entries(POSITIVE_TERMS).map(([t, w]) => [t, w, 1] as [string, number, 1]),
    ...Object.entries(NEGATIVE_TERMS).map(([t, w]) => [t, w, -1] as [string, number, -1]),
  ]
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[0].split(" ").length - a[0].split(" ").length);
  for (const [term, weight, sign] of lexicon) {
    const parts = term.split(" ");
    for (let i = 0; i + parts.length <= words.length; i++) {
      if (parts.some((p, k) => used[i + k] || words[i + k] !== p)) continue;
      for (let k = 0; k < parts.length; k++) used[i + k] = true;
      const negated = (i > 0 && NEGATIONS.has(words[i - 1])) || (i > 1 && NEGATIONS.has(words[i - 2]));
      const s = negated ? -sign : sign;
      score += s * weight;
      (s > 0 ? positives : negatives).push(negated ? `tidak ${term}` : term);
    }
  }
  score = Math.round(score * 100) / 100;
  return { label: score >= 1 ? "POSITIF" : score <= -1 ? "NEGATIF" : "NETRAL", score, positives, negatives };
}

/* ---------------- pencocokan ticker ---------------- */

/** Kode IDX yang juga kata umum Indonesia/Inggris: hanya cocok bila ada konteks saham. */
export const AMBIGUOUS_TICKERS = new Set(["BUKA", "EMAS", "MAPA", "MAIN", "AKSI", "BOLA", "DATA", "GOOD", "HOME", "NICE", "PURE", "SAFE", "SOFA", "TIME", "BEST", "BELI", "JAVA", "CITY", "FOOD", "MEGA", "BANK", "AUTO", "ASIA"]);

export interface TickerCandidate {
  /** Kunci aset, mis. `IDX:BBCA`. */
  key: string;
  symbol: string;
  /** Nama perusahaan (opsional) untuk dicocokkan tanpa membedakan huruf besar/kecil. */
  name?: string;
}

/** Nama inti perusahaan tanpa "PT", "Tbk", "Inc.", "(Persero)", dll. */
export function coreCompanyName(name: string): string {
  return name
    .replace(/\((persero)\)/gi, " ")
    .replace(/\b(PT|Tbk|Inc|Corp|Corporation|Company|Co|Ltd|Limited|Plc|Persero|Holdings?)\b\.?/gi, " ")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Cari ticker yang disebut di teks. Aturan aman:
 * - kode IDX 4 huruf harus ditulis huruf besar sebagai kata utuh (bukan bagian kata lain);
 * - kode yang juga kata umum (BUKA, EMAS, …) hanya cocok dengan konteks: `(BUKA)`, `BUKA.JK`, `saham BUKA`, `emiten BUKA`;
 * - kode non-IDX ≤ 2 huruf hanya cocok sebagai `$X`/`(X)`; nama perusahaan ≥ 6 huruf boleh dicocokkan.
 * Judul yang seluruhnya huruf besar tidak dipakai untuk kode tanpa konteks (agar kata biasa tidak tertangkap).
 */
export function matchTickers(text: string, idxUniverse: readonly string[], extra: readonly TickerCandidate[] = []): string[] {
  if (!text) return [];
  const letters = text.replace(/[^A-Za-z]/g, "");
  const shouting = letters.length > 12 && letters === letters.toUpperCase();
  const found = new Set<string>();
  // Konteks saham: (KODE), KODE.JK, $KODE, atau "saham/emiten/kode/ticker/stock KODE" (kode tetap huruf besar).
  const context = (code: string) => new RegExp(`(\\(${code}\\)|\\b${code}\\.JK\\b|\\$${code}\\b|\\b(?:[Ss]aham|SAHAM|[Ee]miten|EMITEN|[Kk]ode|[Tt]icker|[Ss]tock)\\s+${code}\\b)`).test(text);
  const plain = (code: string) => !shouting && new RegExp(`(^|[^A-Za-z0-9])${code}(?![A-Za-z0-9])`).test(text);

  const check = (key: string, code: string, market?: string) => {
    if (!/^[A-Z0-9.^=-]{1,12}$/.test(code)) return;
    const c = escapeRe(code);
    const short = code.length <= 2 && market !== "IDX";
    const ok = short ? new RegExp(`(\\$${c}\\b|\\(${c}\\))`).test(text) : AMBIGUOUS_TICKERS.has(code) || shouting ? context(c) : plain(c) || context(c);
    if (ok) found.add(key);
  };
  for (const code of idxUniverse) check(`IDX:${code}`, code, "IDX");
  for (const t of extra) {
    const market = t.key.split(":")[0];
    check(t.key, t.symbol.toUpperCase(), market);
    const core = t.name ? coreCompanyName(t.name) : "";
    if (core.length >= 6 && new RegExp(`\\b${escapeRe(core)}\\b`, "i").test(text)) found.add(t.key);
  }
  return [...found];
}
