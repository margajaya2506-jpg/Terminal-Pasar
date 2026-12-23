import { describe, expect, it } from "vitest";
import {
  LUNAR_DISCLAIMER,
  SYNODIC_MONTH_DAYS,
  computeLunarEvents,
  formatLunarPill,
  getLunarStatus,
  isNearMoonPhase,
  lunarPillTitle,
  type LunarStatus,
} from "../lunarCycle";

const DAY = 86_400;
const HOUR = 3_600;
const at = (iso: string) => Date.parse(iso) / 1000;

describe("computeLunarEvents: akurasi terhadap tanggal astronomi", () => {
  const ev = computeLunarEvents(at("2024-01-01T00:00:00Z"), at("2026-02-01T00:00:00Z"), 0);
  const nearest = (kind: string, t: number) => ev.filter((e) => e.kind === kind).reduce((a, b) => (Math.abs(b.time - t) < Math.abs(a.time - t) ? b : a));

  for (const [kind, iso] of [
    ["NEW_MOON", "2024-01-11T11:57:00Z"],
    ["FULL_MOON", "2024-01-25T17:54:00Z"],
    ["NEW_MOON", "2026-01-18T19:52:00Z"],
  ] as const) {
    it(`${kind} ${iso} dalam toleransi ≤ 4 jam`, () => {
      const e = nearest(kind, at(iso));
      expect(Math.abs(e.time - at(iso))).toBeLessThanOrEqual(4 * HOUR);
    });
  }

  it("bergantian NEW/FULL, berjarak ~setengah bulan sinodik, terurut", () => {
    for (let i = 1; i < ev.length; i++) {
      expect(ev[i].kind).not.toBe(ev[i - 1].kind);
      const gap = (ev[i].time - ev[i - 1].time) / DAY;
      expect(gap).toBeGreaterThan(13.5);
      expect(gap).toBeLessThan(16);
    }
    const nms = ev.filter((e) => e.kind === "NEW_MOON");
    const avg = (nms.at(-1)!.time - nms[0].time) / DAY / (nms.length - 1);
    expect(avg).toBeCloseTo(SYNODIC_MONTH_DAYS, 1);
  });

  it("rentang + proyeksi: event sesudah endTime ditandai projected", () => {
    const start = at("2024-01-01T00:00:00Z");
    const end = at("2024-01-20T00:00:00Z");
    const list = computeLunarEvents(start, end, 35);
    expect(list.every((e) => e.time >= start && e.time <= end + 35 * DAY)).toBe(true);
    expect(list.filter((e) => !e.projected).map((e) => e.kind)).toEqual(["NEW_MOON"]);
    expect(list.filter((e) => e.projected).every((e) => e.time > end)).toBe(true);
    expect(list.filter((e) => e.projected).length).toBeGreaterThanOrEqual(2);
    expect(computeLunarEvents(start, end, 0).every((e) => !e.projected)).toBe(true);
  });
});

describe("isNearMoonPhase", () => {
  it("±1,5 hari dari fase; di luar jendela false", () => {
    const nm = at("2024-01-11T11:57:00Z");
    expect(isNearMoonPhase(nm, "NEW_MOON")).toBe(true);
    expect(isNearMoonPhase(nm + 1.4 * DAY, "NEW_MOON")).toBe(true);
    expect(isNearMoonPhase(nm - 1.4 * DAY, "NEW_MOON")).toBe(true);
    expect(isNearMoonPhase(nm + 1.6 * DAY, "NEW_MOON")).toBe(false);
    expect(isNearMoonPhase(nm, "FULL_MOON")).toBe(false);
    expect(isNearMoonPhase(at("2024-01-25T17:54:00Z"), "FULL_MOON")).toBe(true);
    expect(isNearMoonPhase(nm + 3 * DAY, "NEW_MOON", 3.5)).toBe(true);
  });

  it("New Moon di akhir pekan tetap tertangkap di hari bursa terdekat (bar 1D IDX ~02:00 UTC)", () => {
    // New Moon Sabtu 2025-03-29 ~10:58 UTC → bar Jumat 2025-03-28 tertangkap.
    expect(isNearMoonPhase(at("2025-03-28T02:00:00Z"), "NEW_MOON")).toBe(true);
    // New Moon Minggu 2024-03-10 ~09:00 UTC → bar Senin 2024-03-11 tertangkap.
    expect(isNearMoonPhase(at("2024-03-11T02:00:00Z"), "NEW_MOON")).toBe(true);
    // New Moon Minggu 2026-01-18 ~19:52 UTC → bar Senin 2026-01-19 (US 14:30 UTC) tertangkap.
    expect(isNearMoonPhase(at("2026-01-19T14:30:00Z"), "NEW_MOON")).toBe(true);
    // Hari bursa yang jauh dari fase tidak ikut.
    expect(isNearMoonPhase(at("2025-03-25T02:00:00Z"), "NEW_MOON")).toBe(false);
  });
});

describe("getLunarStatus & pill", () => {
  it("WAXING setelah New Moon, WANING setelah Full Moon; iluminasi 0–100", () => {
    const nm = at("2024-01-11T11:57:00Z");
    const s0 = getLunarStatus(nm + 60);
    expect(s0.currentPhase).toBe("WAXING");
    expect(s0.illuminationPct).toBeLessThan(1);
    expect(s0.inWindow).toBe(true);
    expect(s0.activeKind).toBe("NEW_MOON");
    expect(s0.daysSinceNewMoon).toBeLessThan(0.01);
    const s1 = getLunarStatus(at("2024-01-18T12:00:00Z")); // ~kuartal pertama
    expect(s1.currentPhase).toBe("WAXING");
    expect(s1.illuminationPct).toBeGreaterThan(35);
    expect(s1.illuminationPct).toBeLessThan(65);
    expect(s1.inWindow).toBe(false);
    expect(s1.activeKind).toBeNull();
    expect(s1.nextEvent.kind).toBe("FULL_MOON");
    expect(s1.nextEvent.daysAway).toBeCloseTo((at("2024-01-25T17:54:00Z") - at("2024-01-18T12:00:00Z")) / DAY, 1);
    const s2 = getLunarStatus(at("2024-01-25T18:00:00Z"));
    expect(s2.currentPhase).toBe("WANING");
    expect(s2.illuminationPct).toBeGreaterThan(99);
    expect(s2.activeKind).toBe("FULL_MOON");
    const s3 = getLunarStatus(at("2024-02-02T00:00:00Z"));
    expect(s3.currentPhase).toBe("WANING");
    expect(s3.nextEvent.kind).toBe("NEW_MOON");
    for (let t = at("2024-01-01T00:00:00Z"); t < at("2024-03-01T00:00:00Z"); t += 0.37 * DAY) {
      const s = getLunarStatus(t);
      expect(s.illuminationPct).toBeGreaterThanOrEqual(0);
      expect(s.illuminationPct).toBeLessThanOrEqual(100);
      expect(s.daysSinceNewMoon).toBeGreaterThanOrEqual(0);
      expect(s.daysSinceNewMoon).toBeLessThan(30);
    }
  });

  it("teks pill: Aktif, H-n, Waxing/Waning", () => {
    const base: LunarStatus = { currentPhase: "WAXING", daysSinceNewMoon: 8, illuminationPct: 60, nextEvent: { kind: "FULL_MOON", time: 0, daysAway: 6.2 }, inWindow: false, activeKind: null };
    expect(formatLunarPill({ ...base, inWindow: true, activeKind: "NEW_MOON" })).toBe("🌑 New Moon · Aktif");
    expect(formatLunarPill({ ...base, inWindow: true, activeKind: "FULL_MOON" })).toBe("🌕 Full Moon · Aktif");
    expect(formatLunarPill({ ...base, nextEvent: { kind: "FULL_MOON", time: 0, daysAway: 0.8 + 1 } })).toBe("🌕 Full Moon · H-2");
    expect(formatLunarPill({ ...base, nextEvent: { kind: "FULL_MOON", time: 0, daysAway: 0.9 } })).toBe("🌕 Full Moon · H-1");
    expect(formatLunarPill(base)).toBe("🌒 Waxing · FM ~6h");
    expect(formatLunarPill({ ...base, currentPhase: "WANING", nextEvent: { kind: "NEW_MOON", time: 0, daysAway: 9.6 } })).toBe("🌘 Waning · NM ~10h");
  });

  it("tooltip memuat disclaimer edukatif", () => {
    const t = lunarPillTitle(getLunarStatus(at("2024-01-18T12:00:00Z")));
    expect(LUNAR_DISCLAIMER).toBe("Estimasi fase bulan astronomis (Jean Meeus) untuk eksperimen riset siklikal objektif, bukan sinyal pasti.");
    expect(t).toContain(LUNAR_DISCLAIMER);
    expect(t).toContain("Full Moon berikutnya 2024-01-25");
  });
});
