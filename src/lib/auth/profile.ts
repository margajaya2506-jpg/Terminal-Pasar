/** Utilitas profil lokal (tanpa I/O) — dipakai useAuthStore & test. */

export type AuthProvider = "local" | "google";

export interface AuthUser {
  /** Id stabil: `local:<email huruf kecil>`. */
  id: string;
  name: string;
  email: string;
  initials: string;
  provider: AuthProvider;
  signedInAt: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function initialsOf(name: string, email = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const raw = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? email).slice(0, 2);
  return raw.toUpperCase() || "?";
}

export type ProfileError = "name" | "email";

/** Validasi form profil lokal. Nama 2–60 karakter, email berformat wajar. */
export function validateProfile(name: string, email: string): ProfileError | null {
  const n = name.trim();
  if (n.length < 2 || n.length > 60) return "name";
  if (!EMAIL_RE.test(normalizeEmail(email))) return "email";
  return null;
}

export function makeLocalUser(name: string, email: string, nowMs: number): AuthUser {
  const e = normalizeEmail(email);
  const n = name.trim().replace(/\s+/g, " ");
  return { id: `local:${e}`, name: n, email: e, initials: initialsOf(n, e), provider: "local", signedInAt: new Date(nowMs).toISOString() };
}
