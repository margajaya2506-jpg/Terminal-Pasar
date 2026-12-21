"use client";

import { useEffect, useRef, useState } from "react";
import { Info, LogOut, X } from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import { Modal } from "@/components/ui/Modal";
import { IconButton } from "@/components/ui/IconButton";
import { useAuthStore } from "@/store/useAuthStore";
import { useTerminalStore } from "@/store/useTerminalStore";

const ERRORS = { name: "Nama minimal 2 karakter.", email: "Masukkan email yang valid." } as const;

/** Masuk dengan profil lokal; Google OAuth tampil siap bila kredensial server terisi. */
export function SignInModal() {
  const open = useTerminalStore((s) => s.signInOpen);
  const setOpen = useTerminalStore((s) => s.setSignInOpen);
  const user = useAuthStore((s) => s.user);
  const signInLocal = useAuthStore((s) => s.signInLocal);
  const signOut = useAuthStore((s) => s.signOut);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [google, setGoogle] = useState<boolean | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (!user) requestAnimationFrame(() => nameRef.current?.focus());
    let alive = true;
    fetch("/api/auth/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: { google?: boolean } | null) => alive && setGoogle(Boolean(p?.google)))
      .catch(() => alive && setGoogle(false));
    return () => {
      alive = false;
    };
  }, [open, user]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = signInLocal(name, email);
    setError(err);
    if (!err) {
      setName("");
      setEmail("");
      close();
    }
  };

  return (
    <Modal open={open} onClose={close} labelledBy="signin-title" className="max-w-sm">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 id="signin-title" className="text-sm font-semibold text-fg">
          {user ? "Akun" : `Masuk ke ${APP_CONFIG.name}`}
        </h2>
        <IconButton label="Tutup" onClick={close}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      {user ? (
        <div className="space-y-4 px-4 py-5" data-testid="account-panel">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{user.initials}</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-fg">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.email}</div>
              <div className="text-[10px] text-subtle">Profil lokal · watchlist tersimpan di perangkat ini</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              signOut();
              close();
            }}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-line-strong text-xs font-medium text-fg hover:border-down hover:text-down"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      ) : (
        <div className="space-y-4 px-4 py-5">
          <form onSubmit={submit} className="space-y-3" noValidate>
            <p className="text-xs leading-relaxed text-muted">Masuk dengan profil lokal untuk menyimpan watchlist favorit per akun di browser ini.</p>
            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Nama</span>
              <input
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                aria-invalid={error === "name"}
                className="h-9 w-full rounded-md border border-line bg-panel-2 px-2.5 text-sm text-fg outline-none focus:border-accent"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                aria-invalid={error === "email"}
                className="h-9 w-full rounded-md border border-line bg-panel-2 px-2.5 text-sm text-fg outline-none focus:border-accent"
              />
            </label>
            {error && (
              <p role="alert" className="text-[11px] text-down">
                {ERRORS[error]}
              </p>
            )}
            <button type="submit" className="h-9 w-full rounded-md bg-accent text-xs font-semibold text-white hover:opacity-90">
              Masuk dengan profil lokal
            </button>
          </form>

          <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-subtle">
            <span className="h-px flex-1 bg-line" /> atau <span className="h-px flex-1 bg-line" />
          </div>

          <button
            type="button"
            disabled
            title={google ? "Kredensial Google terdeteksi; aktifkan route Auth.js sesuai README" : "Google OAuth belum dikonfigurasi"}
            className="flex h-10 w-full cursor-not-allowed items-center justify-center gap-3 rounded-md border border-line-strong bg-panel-2 text-sm font-medium text-fg opacity-70"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full border border-line-strong text-[11px] font-bold">G</span>
            Lanjutkan dengan Google
          </button>
          <div className="flex items-start gap-2 rounded-md border border-line bg-panel-2 p-3 text-[11px] text-muted" data-testid="google-status">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {google === null
                ? "Memeriksa konfigurasi Google…"
                : google
                  ? "GOOGLE_CLIENT_ID & SECRET terdeteksi di server. Aktifkan route OAuth (Auth.js) sesuai README untuk login Google penuh."
                  : "Google OAuth belum dikonfigurasi. Isi GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET (lihat .env.example & README)."}
            </span>
          </div>
        </div>
      )}
    </Modal>
  );
}
