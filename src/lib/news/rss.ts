/**
 * Parser RSS 2.0 & Atom murni TypeScript (tanpa dependensi XML). Tag HTML dibuang, entitas di-decode, dan link
 * hanya diterima bila protokolnya `http:`/`https:` (mencegah `javascript:` dsb.).
 */

export interface FeedItem {
  title: string;
  link: string;
  /** ISO 8601, atau `null` bila tanggal tidak ada/tidak valid. */
  publishedAt: string | null;
  summary: string;
  source: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };

/** Decode entitas HTML/XML bernama & numerik (desimal/heksadesimal). Entitas tak dikenal dibiarkan apa adanya. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[code.toLowerCase()] ?? m;
  });
}

/** Buang CDATA, tag HTML (termasuk script/style beserta isinya), decode entitas, rapikan spasi. */
export function cleanText(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Entitas yang menyembunyikan tag (mis. &lt;p&gt;) ikut dibuang setelah decode pertama.
  for (let pass = 0; pass < 2; pass++) {
    s = s
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " ");
    s = decodeEntities(s);
  }
  return s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** Link aman: hanya http/https absolut; selain itu string kosong. */
export function safeLink(raw: string | null | undefined): string {
  const s = cleanText(raw);
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function toIso(raw: string | null | undefined): string | null {
  const s = cleanText(raw);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Isi elemen pertama `<tag>` (abaikan namespace prefix seperti `dc:date` bila diminta lewat `tag` lengkap). */
function inner(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  return re.exec(block)?.[1] ?? null;
}

function atomLink(block: string): string | null {
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1]);
  const attr = (a: string, name: string) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(a)?.[1] ?? null;
  const alt = links.find((a) => {
    const rel = attr(a, "rel");
    return !rel || rel === "alternate";
  });
  return alt ? attr(alt, "href") : null;
}

/** Parse RSS 2.0 (`<item>`) atau Atom (`<entry>`). Item tanpa judul atau tanpa link valid dibuang. */
export function parseFeed(xml: string, source: string, limit = 50): FeedItem[] {
  if (!xml || typeof xml !== "string") return [];
  const out: FeedItem[] = [];
  const isAtom = /<feed\b/i.test(xml) && !/<rss\b/i.test(xml);
  const blocks = [...xml.matchAll(isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]);
  for (const b of blocks) {
    const title = cleanText(inner(b, "title"));
    const link = safeLink(isAtom ? atomLink(b) : (inner(b, "link") ?? inner(b, "guid")));
    if (!title || !link) continue;
    const date = isAtom ? (inner(b, "updated") ?? inner(b, "published")) : (inner(b, "pubDate") ?? inner(b, "dc:date"));
    const summary = cleanText(isAtom ? (inner(b, "summary") ?? inner(b, "content")) : (inner(b, "description") ?? inner(b, "content:encoded"))).slice(0, 400);
    out.push({ title: title.slice(0, 300), link, publishedAt: toIso(date), summary, source });
    if (out.length >= limit) break;
  }
  return out;
}
