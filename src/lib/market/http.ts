export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const DEFAULT_TIMEOUT_MS = 6_000;

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** GET JSON dengan AbortSignal bersama; melempar error untuk status non-2xx. */
export async function getJson<T>(fetchImpl: FetchLike, url: string, signal: AbortSignal): Promise<T> {
  const res = await fetchImpl(url, {
    signal,
    cache: "no-store",
    headers: { accept: "application/json", "user-agent": BROWSER_UA },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

/** AbortController yang otomatis abort setelah `ms`. */
export function timeoutController(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`timeout after ${ms}ms`)), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

export function toNumber(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}
