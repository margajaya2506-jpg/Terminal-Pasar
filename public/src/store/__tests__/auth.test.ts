import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initialsOf, makeLocalUser, validateProfile } from "@/lib/auth/profile";

// localStorage sederhana untuk lingkungan Node.
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
});

type Stores = typeof import("../useAuthStore") & typeof import("../useTerminalStore") & typeof import("@/data/mockMarketData");
let S: Stores;

beforeAll(async () => {
  S = { ...(await import("../useAuthStore")), ...(await import("../useTerminalStore")), ...(await import("@/data/mockMarketData")) };
});

beforeEach(() => {
  mem.clear();
  S.useAuthStore.setState({ user: null, favoritesByUser: {}, guestFavorites: null });
  S.useTerminalStore.setState({ favorites: ["IDX:BBCA", "US:AAPL"] });
});

describe("profil lokal", () => {
  it("validasi nama & email", () => {
    expect(validateProfile("M", "m@x.co")).toBe("name");
    expect(validateProfile("Matthew", "bukan-email")).toBe("email");
    expect(validateProfile("  Matthew  ", " M@Example.COM ")).toBeNull();
  });

  it("id stabil dari email, inisial dari nama", () => {
    const u = makeLocalUser(" Budi  Santoso ", "Budi@Mail.com", 0);
    expect(u).toMatchObject({ id: "local:budi@mail.com", name: "Budi Santoso", email: "budi@mail.com", initials: "BS", provider: "local" });
    expect(initialsOf("matthew")).toBe("MA");
  });
});

describe("auth store", () => {
  it("sign in: user aktif, akun baru mewarisi favorit tamu", () => {
    expect(S.useAuthStore.getState().signInLocal("Matthew", "matt@example.com")).toBeNull();
    const s = S.useAuthStore.getState();
    expect(s.user?.initials).toBe("MA");
    expect(s.favoritesByUser["local:matt@example.com"]).toEqual(["IDX:BBCA", "US:AAPL"]);
    expect(s.guestFavorites).toEqual(["IDX:BBCA", "US:AAPL"]);
  });

  it("input tidak valid ditolak tanpa mengubah sesi", () => {
    expect(S.useAuthStore.getState().signInLocal("Matthew", "salah")).toBe("email");
    expect(S.useAuthStore.getState().user).toBeNull();
  });

  it("favorit per akun: perubahan tersimpan ke akun, sign out memulihkan favorit tamu", () => {
    const auth = () => S.useAuthStore.getState();
    auth().signInLocal("Ani", "ani@example.com");
    S.useTerminalStore.getState().toggleFavorite("CRYPTO:BTCUSDT");
    expect(auth().favoritesByUser["local:ani@example.com"]).toContain("CRYPTO:BTCUSDT");

    auth().signOut();
    expect(auth().user).toBeNull();
    expect(S.useTerminalStore.getState().favorites).toEqual(["IDX:BBCA", "US:AAPL"]);

    // Akun lain mewarisi favorit tamu, bukan milik Ani.
    auth().signInLocal("Budi", "budi@example.com");
    expect(S.useTerminalStore.getState().favorites).not.toContain("CRYPTO:BTCUSDT");
    auth().signOut();

    // Masuk lagi sebagai Ani → favoritnya kembali.
    auth().signInLocal("Ani", "ANI@example.com");
    expect(S.useTerminalStore.getState().favorites).toContain("CRYPTO:BTCUSDT");
  });

  it("berganti akun tanpa keluar tetap menyimpan favorit akun lama", () => {
    const auth = () => S.useAuthStore.getState();
    auth().signInLocal("Ani", "ani@example.com");
    S.useTerminalStore.getState().toggleFavorite("FX:USDIDR");
    auth().signInLocal("Budi", "budi@example.com");
    expect(auth().favoritesByUser["local:ani@example.com"]).toContain("FX:USDIDR");
    auth().signOut();
    expect(S.useTerminalStore.getState().favorites).toEqual(["IDX:BBCA", "US:AAPL"]);
  });

  it("sign out tanpa sesi tidak melakukan apa-apa; tanpa favorit tamu memakai default", () => {
    S.useAuthStore.getState().signOut();
    expect(S.useTerminalStore.getState().favorites).toEqual(["IDX:BBCA", "US:AAPL"]);
    S.useAuthStore.setState({ user: makeLocalUser("X Y", "x@y.co", 0), guestFavorites: null });
    S.useAuthStore.getState().signOut();
    expect(S.useTerminalStore.getState().favorites).toEqual(S.DEFAULT_FAVORITES);
  });

  it("persistensi: sesi & favorit per akun bertahan setelah muat ulang", async () => {
    S.useAuthStore.getState().signInLocal("Matthew", "matt@example.com");
    const saved = mem.get("terminal-pasar:auth")!;
    const raw = JSON.parse(saved);
    expect(raw.state.user.email).toBe("matt@example.com");
    expect(raw.state.favoritesByUser["local:matt@example.com"]).toEqual(["IDX:BBCA", "US:AAPL"]);

    // Simulasikan tab baru: state di memori kosong (setState ikut menulis storage, jadi isi
    // storage dikembalikan seperti saat tab lama ditutup), lalu hidrasi dari localStorage.
    S.useAuthStore.setState({ user: null, favoritesByUser: {}, guestFavorites: null });
    mem.set("terminal-pasar:auth", saved);
    await S.useAuthStore.persist.rehydrate();
    expect(S.useAuthStore.getState().user?.name).toBe("Matthew");
    expect(S.useAuthStore.getState().favoritesByUser["local:matt@example.com"]).toEqual(["IDX:BBCA", "US:AAPL"]);

    S.useAuthStore.getState().signOut();
    expect(JSON.parse(mem.get("terminal-pasar:auth")!).state.user).toBeNull();
  });
});
