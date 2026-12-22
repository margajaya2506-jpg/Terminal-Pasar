import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTACK_SEC,
  SILENT_GAIN,
  SOUND_EVENTS,
  SOUND_RECIPES,
  __resetAudioContext,
  closeSoundFor,
  createProgressTracker,
  getAudioContext,
  playSound,
  progressSoundFor,
  type AudioContextLike,
} from "../soundFx";

/** AudioContext tiruan yang mencatat setiap oscillator, gain, dan jadwal parameter. */
function mockContext(state: AudioContextState = "running") {
  const log = { oscillators: [] as any[], gains: [] as any[], resumed: 0 };
  const param = () => {
    const calls: [string, number, number][] = [];
    return {
      calls,
      setValueAtTime: (v: number, t: number) => calls.push(["set", v, t]),
      linearRampToValueAtTime: (v: number, t: number) => calls.push(["linear", v, t]),
      exponentialRampToValueAtTime: (v: number, t: number) => calls.push(["exp", v, t]),
    };
  };
  const destination = { id: "dest" };
  const ctx = {
    currentTime: 10,
    state,
    destination,
    resume: vi.fn(async () => {
      log.resumed++;
    }),
    createOscillator: () => {
      const o: any = { type: "sine", frequency: param(), connected: null, started: -1, stopped: -1 };
      o.connect = (n: any) => (o.connected = n);
      o.start = (t: number) => (o.started = t);
      o.stop = (t: number) => (o.stopped = t);
      log.oscillators.push(o);
      return o;
    },
    createGain: () => {
      const g: any = { gain: param(), connected: null };
      g.connect = (n: any) => (g.connected = n);
      log.gains.push(g);
      return g;
    },
  };
  return { ctx: ctx as unknown as AudioContextLike, log, destination };
}

afterEach(() => {
  __resetAudioContext();
  vi.unstubAllGlobals();
});

describe("playSound di lingkungan tanpa AudioContext", () => {
  it("tidak melempar dan mengembalikan false (Node, tanpa window)", () => {
    expect(typeof window).toBe("undefined");
    expect(getAudioContext()).toBeNull();
    for (const ev of SOUND_EVENTS) expect(() => playSound(ev)).not.toThrow();
    expect(playSound("tp1", { enabled: true, volume: 1 })).toBe(false);
  });

  it("window tanpa AudioContext, atau konstruktor yang melempar → false tanpa error", () => {
    vi.stubGlobal("window", {});
    expect(playSound("entry")).toBe(false);
    __resetAudioContext();
    vi.stubGlobal("window", {
      AudioContext: class {
        constructor() {
          throw new Error("blocked");
        }
      },
    });
    expect(() => playSound("alert")).not.toThrow();
    expect(playSound("alert")).toBe(false);
  });

  it("context yang rusak di tengah jalan tidak melempar", () => {
    const broken = { currentTime: 0, state: "running", destination: {}, createGain: () => ({}), createOscillator: () => { throw new Error("x"); } } as unknown as AudioContextLike;
    expect(playSound("sl", { context: broken })).toBe(false);
  });
});

describe("enabled / volume", () => {
  it("tidak memutar saat enabled false atau volume <= 0", () => {
    const { ctx, log } = mockContext();
    expect(playSound("tp2", { enabled: false, volume: 0.5, context: ctx })).toBe(false);
    expect(playSound("tp2", { enabled: true, volume: 0, context: ctx })).toBe(false);
    expect(playSound("tp2", { enabled: true, volume: -1, context: ctx })).toBe(false);
    expect(log.oscillators).toHaveLength(0);
    expect(log.resumed).toBe(0);
  });

  it("puncak amplop diskalakan dengan volume", () => {
    const a = mockContext();
    const b = mockContext();
    playSound("alert", { volume: 1, context: a.ctx });
    playSound("alert", { volume: 0.25, context: b.ctx });
    const peak = (l: typeof a.log) => l.gains[0].gain.calls.find((c: any) => c[0] === "linear")[1];
    expect(peak(a.log)).toBeCloseTo(SOUND_RECIPES.alert[0].level, 6);
    expect(peak(b.log)).toBeCloseTo(SOUND_RECIPES.alert[0].level * 0.25, 6);
  });

  it("AudioContext suspended → resume() dipanggil", () => {
    const { ctx, log } = mockContext("suspended");
    expect(playSound("lock", { context: ctx })).toBe(true);
    expect(log.resumed).toBe(1);
  });
});

describe("oscillator & amplop untuk ketujuh SoundEvent", () => {
  it.each(SOUND_EVENTS.map((e) => [e]))("%s", (ev) => {
    const { ctx, log, destination } = mockContext();
    expect(playSound(ev, { volume: 0.5, context: ctx })).toBe(true);
    const recipe = SOUND_RECIPES[ev];
    expect(log.oscillators).toHaveLength(recipe.length);
    expect(log.gains).toHaveLength(recipe.length);
    recipe.forEach((n, i) => {
      const o = log.oscillators[i];
      const g = log.gains[i];
      expect(o.type).toBe(n.type);
      expect(o.frequency.calls[0]).toEqual(["set", n.freq, expect.any(Number)]);
      expect(o.connected).toBe(g);
      expect(g.connected).toBe(destination);
      const [set, lin, exp] = g.gain.calls;
      // senyap → attack linear ≤ 10 ms → release eksponensial ke senyap
      expect(set[0]).toBe("set");
      expect(set[1]).toBe(SILENT_GAIN);
      expect(lin[0]).toBe("linear");
      expect(lin[1]).toBeCloseTo(n.level * 0.5, 6);
      expect(lin[2] - set[2]).toBeLessThanOrEqual(ATTACK_SEC + 1e-9);
      expect(lin[2] - set[2]).toBeGreaterThan(0);
      expect(exp[0]).toBe("exp");
      expect(exp[1]).toBe(SILENT_GAIN);
      expect(exp[2]).toBeCloseTo(set[2] + n.duration, 6);
      expect(o.started).toBeCloseTo(set[2], 9);
      expect(o.stopped).toBeGreaterThan(exp[2]);
    });
  });

  it("nada sesuai spesifikasi: tp1 C5→E5, tp2 C5→E5→G5 naik, sl E4→C4 turun, unlock meluncur turun", () => {
    const f = (ev: keyof typeof SOUND_RECIPES) => SOUND_RECIPES[ev].map((n) => Math.round(n.freq));
    expect(f("tp1")).toEqual([523, 659]);
    expect(f("tp2")).toEqual([523, 659, 784]);
    expect(f("sl")).toEqual([330, 262]);
    const u = SOUND_RECIPES.unlock[0];
    expect(u.toFreq!).toBeLessThan(u.freq);
    const entryEnd = Math.max(...SOUND_RECIPES.entry.map((n) => n.start + n.duration));
    expect(entryEnd).toBeCloseTo(0.12, 2);
    expect(SOUND_RECIPES.alert.filter((n) => n.level > 0.2)).toHaveLength(1);
    const { ctx, log } = mockContext();
    playSound("unlock", { context: ctx });
    expect(log.oscillators[0].frequency.calls[1][0]).toBe("exp");
  });
});

describe("edge-trigger transisi status", () => {
  it("progressSoundFor: bunyi hanya saat status berpindah", () => {
    expect(progressSoundFor(undefined, "HIT_TP1")).toBeNull();
    expect(progressSoundFor("ACTIVE", "ACTIVE")).toBeNull();
    expect(progressSoundFor("ACTIVE", "HIT_TP1")).toBe("tp1");
    expect(progressSoundFor("HIT_TP1", "HIT_TP1")).toBeNull();
    expect(progressSoundFor("HIT_TP1", "HIT_TP2")).toBe("tp2");
    expect(progressSoundFor("ACTIVE", "HIT_SL")).toBe("sl");
    expect(progressSoundFor("HIT_SL", "ACTIVE")).toBeNull();
    expect(progressSoundFor("ACTIVE", null)).toBeNull();
  });

  it("tracker: sekali per transisi, tidak bunyi saat dimuat / tiap tick / ganti rencana", () => {
    const t = createProgressTracker();
    const plan = "CRYPTO:BTCUSDT:1m|100";
    const seq = (["ACTIVE", "ACTIVE", "ACTIVE", "HIT_TP1", "HIT_TP1", "HIT_TP1", "HIT_TP2", "HIT_TP2"] as const).map((s) => t.next(plan, s));
    expect(seq.filter(Boolean)).toEqual(["tp1", "tp2"]);
    // rencana dikunci ulang (lockedAt baru) yang sudah lewat TP1: diingat tanpa bunyi
    expect(t.next("CRYPTO:BTCUSDT:1m|200", "HIT_TP1")).toBeNull();
    expect(t.next("CRYPTO:BTCUSDT:1m|200", "HIT_TP1")).toBeNull();
    // halaman dimuat dengan rencana yang sudah KENA SL
    const fresh = createProgressTracker();
    expect(fresh.next(plan, "HIT_SL")).toBeNull();
    expect(fresh.next(plan, "HIT_SL")).toBeNull();
    // status null sementara (data belum ada) tidak menghapus status terakhir
    const t2 = createProgressTracker();
    expect(t2.next(plan, null)).toBeNull();
    expect(t2.next(plan, "ACTIVE")).toBeNull();
    expect(t2.next(plan, null)).toBeNull();
    expect(t2.next(plan, "HIT_SL")).toBe("sl");
    // rencana dibuka (id null) lalu dikunci lagi
    expect(t2.next(null, null)).toBeNull();
    expect(t2.next(plan, "ACTIVE")).toBeNull();
  });

  it("closeSoundFor: TP / close hijau → tp1, SL / close merah → sl", () => {
    expect(closeSoundFor({ exitReason: "TP", netPnl: -1 })).toBe("tp1");
    expect(closeSoundFor({ exitReason: "SL", netPnl: 5 })).toBe("sl");
    expect(closeSoundFor({ exitReason: "MANUAL", netPnl: 12 })).toBe("tp1");
    expect(closeSoundFor({ exitReason: "MANUAL", netPnl: 0 })).toBe("sl");
    expect(closeSoundFor({ exitReason: "MANUAL", netPnl: -3 })).toBe("sl");
  });
});

describe("useSoundStore", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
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
  });

  it("default aktif, volume 0,35; toggle, volume dijepit 0,1–1,0, tersimpan; triggerSound aman tanpa audio", async () => {
    const { useSoundStore, triggerSound, DEFAULT_SOUND_VOLUME } = await import("@/store/useSoundStore");
    expect(useSoundStore.getState()).toMatchObject({ enabled: true, volume: DEFAULT_SOUND_VOLUME });
    expect(DEFAULT_SOUND_VOLUME).toBe(0.35);
    useSoundStore.getState().toggleEnabled();
    expect(useSoundStore.getState().enabled).toBe(false);
    useSoundStore.getState().setVolume(5);
    expect(useSoundStore.getState().volume).toBe(1);
    useSoundStore.getState().setVolume(0);
    expect(useSoundStore.getState().volume).toBe(0.1);
    useSoundStore.getState().setVolume(0.537);
    expect(useSoundStore.getState().volume).toBe(0.54);
    expect(JSON.parse(mem.get("terminal-pasar:sound")!).state).toEqual({ enabled: false, volume: 0.54 });
    expect(() => triggerSound("tp1")).not.toThrow();
    expect(triggerSound("tp1")).toBe(false);
  });
});
