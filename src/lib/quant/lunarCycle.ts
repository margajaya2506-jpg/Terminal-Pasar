/**
 * Lunar Cycle Lab (v1.4): fase bulan New Moon & Full Moon secara astronomis, pure TypeScript tanpa dependensi.
 *
 * Metode Jean Meeus ("Astronomical Algorithms", bab 49): bulan baru/purnama rata-rata dari siklus sinodik
 * 29,530588861 hari, lalu dikoreksi dengan anomali rata-rata Matahari (M), anomali rata-rata Bulan (M′),
 * argumen lintang (F), dan simpul (Ω). Selisih terhadap tabel NASA umumnya hanya beberapa menit, jauh di bawah
 * toleransi ±2–4 jam yang dibutuhkan candle 1D/1W.
 *
 * Hasilnya untuk eksperimen riset siklikal objektif, bukan sinyal pasti.
 */

export type MoonPhaseKind = "NEW_MOON" | "FULL_MOON";

export interface LunarEvent {
  kind: MoonPhaseKind;
  /** Unix timestamp UTC (detik). */
  time: number;
  /** `true` bila sesudah `endTimeSec` (proyeksi ke depan). */
  projected: boolean;
}

export interface LunarStatus {
  currentPhase: "WAXING" | "WANING";
  daysSinceNewMoon: number;
  illuminationPct: number;
  nextEvent: { kind: MoonPhaseKind; time: number; daysAway: number };
  inWindow: boolean;
  activeKind: MoonPhaseKind | null;
}

export const SYNODIC_MONTH_DAYS = 29.530588861;
export const LUNAR_DISCLAIMER = "Estimasi fase bulan astronomis (Jean Meeus) untuk eksperimen riset siklikal objektif, bukan sinyal pasti.";
const DAY = 86_400;
const DEG = Math.PI / 180;
/** Unix epoch dalam Julian Day. */
const JD_UNIX_EPOCH = 2_440_587.5;
/** Perkiraan ΔT (TT − UT) di sekitar 2000–2030, detik. */
const DELTA_T_SEC = 69;

const sin = (deg: number) => Math.sin(deg * DEG);

/** Waktu fase (detik Unix UTC) untuk lunasi `k` (bilangan bulat = New Moon, +0,5 = Full Moon). */
export function moonPhaseTime(k: number): number {
  const full = Math.abs(k - Math.floor(k) - 0.5) < 1e-9;
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  let jde = 2_451_550.09766 + SYNODIC_MONTH_DAYS * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
  const c = full
    ? [-0.40614, 0.17302, 0.01614, 0.01043, 0.00734, -0.00515, 0.00209]
    : [-0.4072, 0.17241, 0.01608, 0.01039, 0.00739, -0.00514, 0.00208];
  jde +=
    c[0] * sin(Mp) +
    c[1] * E * sin(M) +
    c[2] * sin(2 * Mp) +
    c[3] * sin(2 * F) +
    c[4] * E * sin(Mp - M) +
    c[5] * E * sin(Mp + M) +
    c[6] * E * E * sin(2 * M) -
    0.00111 * sin(Mp - 2 * F) -
    0.00057 * sin(Mp + 2 * F) +
    0.00056 * E * sin(2 * Mp + M) -
    0.00042 * sin(3 * Mp) +
    0.00042 * E * sin(M + 2 * F) +
    0.00038 * E * sin(M - 2 * F) -
    0.00024 * E * sin(2 * Mp - M) -
    0.00017 * sin(Om);
  return (jde - JD_UNIX_EPOCH) * DAY - DELTA_T_SEC;
}

/** Lunasi (k) New Moon terdekat sebelum/di sekitar waktu `t`. */
const lunationAt = (t: number) => Math.floor(((t + DELTA_T_SEC) / DAY + JD_UNIX_EPOCH - 2_451_550.09766) / SYNODIC_MONTH_DAYS);

/** Semua NEW_MOON & FULL_MOON dalam [startTimeSec, endTimeSec + projectionDays]; sesudah `endTimeSec` = projected. */
export function computeLunarEvents(startTimeSec: number, endTimeSec: number, projectionDays = 35): LunarEvent[] {
  const until = endTimeSec + projectionDays * DAY;
  const out: LunarEvent[] = [];
  for (let k = lunationAt(startTimeSec) - 1; ; k++) {
    const nm = moonPhaseTime(k);
    if (nm > until) break;
    for (const [kind, time] of [
      ["NEW_MOON", nm],
      ["FULL_MOON", moonPhaseTime(k + 0.5)],
    ] as const) {
      if (time >= startTimeSec && time <= until) out.push({ kind, time, projected: time > endTimeSec });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/** Event NEW/FULL di sekitar `t` (lunasi sebelumnya s.d. sesudahnya), terurut. */
function eventsAround(t: number): { kind: MoonPhaseKind; time: number }[] {
  const k0 = lunationAt(t);
  const out: { kind: MoonPhaseKind; time: number }[] = [];
  for (let k = k0 - 1; k <= k0 + 2; k++) {
    out.push({ kind: "NEW_MOON", time: moonPhaseTime(k) });
    out.push({ kind: "FULL_MOON", time: moonPhaseTime(k + 0.5) });
  }
  return out.sort((a, b) => a.time - b.time);
}

/**
 * `true` bila `barTimeSec` berada dalam ±`toleranceDays` dari fase `kind`. Hanya memakai waktu bar itu sendiri,
 * sehingga aman untuk backtest (fase bulan ditentukan astronomi, bukan harga). Toleransi 1,5 hari agar fase yang
 * jatuh di akhir pekan tetap tertangkap di hari bursa terdekat.
 */
export function isNearMoonPhase(barTimeSec: number, kind: MoonPhaseKind, toleranceDays = 1.5): boolean {
  return eventsAround(barTimeSec).some((e) => e.kind === kind && Math.abs(e.time - barTimeSec) <= toleranceDays * DAY);
}

/** Status fase bulan pada `asOfSec`. */
export function getLunarStatus(asOfSec: number, windowDays = 1.5): LunarStatus {
  const ev = eventsAround(asOfSec);
  const prevNm = [...ev].reverse().find((e) => e.kind === "NEW_MOON" && e.time <= asOfSec)!;
  const nextNm = ev.find((e) => e.kind === "NEW_MOON" && e.time > prevNm.time)!;
  const fm = ev.find((e) => e.kind === "FULL_MOON" && e.time > prevNm.time && e.time < nextNm.time)!;
  const waxing = asOfSec < fm.time;
  // Sudut fase dipetakan per segmen agar iluminasi tepat 0% di New Moon dan 100% di Full Moon hasil Meeus.
  const theta = waxing ? (Math.PI * (asOfSec - prevNm.time)) / (fm.time - prevNm.time) : Math.PI + (Math.PI * (asOfSec - fm.time)) / (nextNm.time - fm.time);
  const illuminationPct = Math.min(100, Math.max(0, ((1 - Math.cos(theta)) / 2) * 100));
  const next = ev.find((e) => e.time > asOfSec)!;
  const nearest = ev.reduce((a, b) => (Math.abs(b.time - asOfSec) < Math.abs(a.time - asOfSec) ? b : a));
  const inWindow = Math.abs(nearest.time - asOfSec) <= windowDays * DAY;
  return {
    currentPhase: waxing ? "WAXING" : "WANING",
    daysSinceNewMoon: (asOfSec - prevNm.time) / DAY,
    illuminationPct,
    nextEvent: { kind: next.kind, time: next.time, daysAway: (next.time - asOfSec) / DAY },
    inWindow,
    activeKind: inWindow ? nearest.kind : null,
  };
}

const NAME: Record<MoonPhaseKind, string> = { NEW_MOON: "New Moon", FULL_MOON: "Full Moon" };
const ICON: Record<MoonPhaseKind, string> = { NEW_MOON: "🌑", FULL_MOON: "🌕" };
/** Hitung mundur "H-n" dipakai bila event berikutnya ≤ 3 hari lagi. */
export const LUNAR_COUNTDOWN_DAYS = 3;

/** Pill singkat: "🌑 New Moon · Aktif", "🌕 Full Moon · H-1", atau "🌒 Waxing · FM ~6h". */
export function formatLunarPill(status: LunarStatus): string {
  if (status.inWindow && status.activeKind) return `${ICON[status.activeKind]} ${NAME[status.activeKind]} · Aktif`;
  const { kind, daysAway } = status.nextEvent;
  if (daysAway <= LUNAR_COUNTDOWN_DAYS) return `${ICON[kind]} ${NAME[kind]} · H-${Math.max(1, Math.ceil(daysAway))}`;
  const short = kind === "FULL_MOON" ? "FM" : "NM";
  return status.currentPhase === "WAXING" ? `🌒 Waxing · ${short} ~${Math.round(daysAway)}h` : `🌘 Waning · ${short} ~${Math.round(daysAway)}h`;
}

const fmtUtc = (t: number) => `${new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

export function lunarPillTitle(status: LunarStatus): string {
  const phase = status.currentPhase === "WAXING" ? "Waxing (menuju purnama)" : "Waning (menuju bulan baru)";
  const active = status.inWindow && status.activeKind ? ` Sedang di jendela ${NAME[status.activeKind]} (±1,5 hari).` : "";
  return `Fase bulan: ${phase}, hari ke-${status.daysSinceNewMoon.toFixed(1)} sejak New Moon, iluminasi ~${Math.round(status.illuminationPct)}%. ${NAME[status.nextEvent.kind]} berikutnya ${fmtUtc(status.nextEvent.time)} (~${status.nextEvent.daysAway.toFixed(1)} hari).${active} ${LUNAR_DISCLAIMER}`;
}
