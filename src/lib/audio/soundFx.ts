/**
 * Efek suara ringan berbasis Web Audio API murni (tanpa file audio eksternal).
 *
 * Aman di SSR/Node/test: `AudioContext` hanya dibuat di browser dan seluruh pemanggilan dibungkus try/catch, sehingga
 * `playSound` tidak pernah melempar error walau audio diblokir (mis. belum ada interaksi pengguna).
 * Setiap nada memakai amplop attack ~10 ms + release eksponensial agar tidak ada bunyi "pop"/"klik" kasar.
 */
import type { SetupProgressStatus } from "@/lib/quant/adaptiveSetup";

export type SoundEvent = "entry" | "lock" | "unlock" | "tp1" | "tp2" | "sl" | "alert";

export const SOUND_EVENTS: readonly SoundEvent[] = ["entry", "lock", "unlock", "tp1", "tp2", "sl", "alert"];

export const SOUND_LABEL: Record<SoundEvent, string> = {
  entry: "Entry",
  lock: "Kunci",
  unlock: "Buka kunci",
  tp1: "TP1",
  tp2: "TP2",
  sl: "SL",
  alert: "Sinyal",
};

/** Satu nada: frekuensi (Hz), mulai & durasi (detik, relatif terhadap awal efek), bentuk gelombang, dan level relatif. */
export interface SoundNote {
  freq: number;
  /** Bila diisi, frekuensi meluncur ke nilai ini sepanjang nada (untuk nada turun/naik). */
  toFreq?: number;
  start: number;
  duration: number;
  type: OscillatorType;
  level: number;
}

/** Frekuensi nada (A4 = 440 Hz). */
export const NOTE = { C4: 261.63, E4: 329.63, C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.51, A5: 880, D5: 587.33 } as const;

export const ATTACK_SEC = 0.01;
/** Nilai gain minimum untuk ramp eksponensial (tidak boleh 0). */
export const SILENT_GAIN = 0.0001;

/** Resep tiap efek suara. Level total dijaga rendah agar sopan di headphone. */
export const SOUND_RECIPES: Record<SoundEvent, readonly SoundNote[]> = {
  // Klik lembut + chime pendek bersih (~120 ms).
  entry: [
    { freq: 1800, start: 0, duration: 0.02, type: "triangle", level: 0.25 },
    { freq: NOTE.E6, start: 0.015, duration: 0.105, type: "sine", level: 0.55 },
  ],
  // "tock-ting": ketukan mekanis rendah lalu denting tinggi.
  lock: [
    { freq: 220, start: 0, duration: 0.05, type: "triangle", level: 0.6 },
    { freq: 1760, start: 0.065, duration: 0.11, type: "sine", level: 0.4 },
  ],
  // Nada turun lembut singkat.
  unlock: [{ freq: NOTE.A5, toFreq: NOTE.D5, start: 0, duration: 0.16, type: "sine", level: 0.45 }],
  // Arpeggio naik 2 nada C5 → E5.
  tp1: [
    { freq: NOTE.C5, start: 0, duration: 0.16, type: "triangle", level: 0.55 },
    { freq: NOTE.E5, start: 0.11, duration: 0.22, type: "triangle", level: 0.55 },
  ],
  // Arpeggio naik 3 nada C5 → E5 → G5.
  tp2: [
    { freq: NOTE.C5, start: 0, duration: 0.16, type: "triangle", level: 0.5 },
    { freq: NOTE.E5, start: 0.11, duration: 0.16, type: "triangle", level: 0.5 },
    { freq: NOTE.G5, start: 0.22, duration: 0.3, type: "triangle", level: 0.55 },
  ],
  // Dua nada turun E4 → C4: tegas tapi tidak mengagetkan.
  sl: [
    { freq: NOTE.E4, start: 0, duration: 0.18, type: "triangle", level: 0.6 },
    { freq: NOTE.C4, start: 0.16, duration: 0.26, type: "triangle", level: 0.6 },
  ],
  // Ping bel lembut satu nada (dengan harmonik tipis).
  alert: [
    { freq: NOTE.C6, start: 0, duration: 0.38, type: "sine", level: 0.5 },
    { freq: NOTE.C6 * 2, start: 0, duration: 0.22, type: "sine", level: 0.12 },
  ],
};

/** Subset AudioContext yang dipakai (memudahkan mock di test). */
export type AudioContextLike = Pick<AudioContext, "currentTime" | "state" | "destination" | "createOscillator" | "createGain"> & {
  resume?: () => Promise<void>;
};

export interface PlaySoundOptions {
  enabled?: boolean;
  /** 0–1. */
  volume?: number;
  /** Untuk test / injeksi; default AudioContext bersama milik browser. */
  context?: AudioContextLike | null;
}

let shared: AudioContextLike | null | undefined;

/** AudioContext bersama (dibuat sekali, malas). `null` di luar browser atau bila tidak didukung/diblokir. */
export function getAudioContext(): AudioContextLike | null {
  if (shared !== undefined) return shared;
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    shared = new Ctor();
  } catch {
    shared = null;
  }
  return shared;
}

/** Hanya untuk test: lupakan AudioContext bersama. */
export function __resetAudioContext() {
  shared = undefined;
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * Mainkan satu efek suara. Mengembalikan `true` bila nada dijadwalkan; `false` bila dimatikan, volume 0, tidak ada
 * AudioContext, atau browser menolak. Tidak pernah melempar error.
 */
export function playSound(event: SoundEvent, opts: PlaySoundOptions = {}): boolean {
  const { enabled = true } = opts;
  const volume = clamp01(opts.volume ?? 0.35);
  if (!enabled || volume <= 0) return false;
  const recipe = SOUND_RECIPES[event];
  if (!recipe) return false;
  try {
    const ctx = opts.context === undefined ? getAudioContext() : opts.context;
    if (!ctx) return false;
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(() => {
        /* diblokir autoplay: abaikan */
      });
    }
    const t0 = ctx.currentTime + 0.005;
    for (const n of recipe) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t0 + n.start;
      const end = start + n.duration;
      const peak = Math.max(SILENT_GAIN * 2, n.level * volume);
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.freq, start);
      if (n.toFreq) osc.frequency.exponentialRampToValueAtTime(n.toFreq, end);
      // Amplop: mulai senyap → attack linear ~10 ms → release eksponensial sampai senyap.
      gain.gain.setValueAtTime(SILENT_GAIN, start);
      gain.gain.linearRampToValueAtTime(peak, start + Math.min(ATTACK_SEC, n.duration / 3));
      gain.gain.exponentialRampToValueAtTime(SILENT_GAIN, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

/** Suara untuk transisi status rencana terkunci; `null` bila tidak ada transisi yang perlu dibunyikan. */
export const PROGRESS_SOUND: Partial<Record<SetupProgressStatus, SoundEvent>> = { HIT_TP1: "tp1", HIT_TP2: "tp2", HIT_SL: "sl" };

/**
 * Edge-trigger: bunyi hanya saat status berpindah. `prev === undefined` (pengamatan pertama, mis. halaman baru dimuat
 * atau rencana baru dikunci) tidak pernah berbunyi.
 */
export function progressSoundFor(prev: SetupProgressStatus | null | undefined, next: SetupProgressStatus | null | undefined): SoundEvent | null {
  if (prev === undefined || next == null || prev === next) return null;
  return PROGRESS_SOUND[next] ?? null;
}

/**
 * Pelacak transisi per rencana (`id` = kunci + waktu kunci). Ganti `id` → status diingat ulang tanpa bunyi.
 * Dipakai dengan `useRef` di komponen; murni sehingga bisa diuji.
 */
export function createProgressTracker() {
  let id: string | null = null;
  let last: SetupProgressStatus | null | undefined;
  return {
    next(planId: string | null, status: SetupProgressStatus | null | undefined): SoundEvent | null {
      if (planId !== id) {
        id = planId;
        last = status ?? undefined;
        return null;
      }
      const sound = progressSoundFor(last, status);
      if (status != null) last = status;
      return sound;
    },
  };
}

/** Suara untuk posisi paper trading yang tertutup: TP / close hijau → `tp1`, SL / close merah → `sl`. */
export function closeSoundFor(trade: { exitReason: string; netPnl: number }): SoundEvent {
  if (trade.exitReason === "TP") return "tp1";
  if (trade.exitReason === "SL") return "sl";
  return trade.netPnl > 0 ? "tp1" : "sl";
}
