/**
 * Dataset cadangan modul Macro & Calendars (Fase 6).
 *
 * Dipakai bila adapter publik (World Bank, FRED) tidak tersedia atau host diblokir, sehingga UI tetap
 * 100% berfungsi offline. Angka adalah PERKIRAAN/CONTOH dengan level realistis, bukan rilis resmi.
 * Tanggal kalender dihitung relatif terhadap minggu berjalan supaya selalu tampak terkini.
 */
import type {
  BondCountryCode,
  BondTenor,
  BondYieldRow,
  CalendarCountry,
  CalendarWeek,
  EarningsEvent,
  EconomicEvent,
  EconomyRow,
  EventImpact,
  IpoEvent,
  YieldPoint,
} from "./macroTypes";
import { BOND_COUNTRIES, buildBondRow } from "@/lib/macro/bonds";
import { surprisePct, verdictOf, weekStartUtc } from "@/lib/macro/calendar";
import { hashString, seededRandom } from "@/lib/market/random";

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Global Government Bond Yields
// ---------------------------------------------------------------------------

/** [yield sekarang, yield ±1 tahun lalu] per tenor, plus volatilitas harian (bps). */
const BOND_ANCHORS: Record<BondCountryCode, { now: Record<BondTenor, number>; yearAgo: Record<BondTenor, number>; volBps: number }> = {
  US: { now: { "10Y": 4.15, "5Y": 3.78, "1Y": 3.55 }, yearAgo: { "10Y": 4.4, "5Y": 4.25, "1Y": 4.2 }, volBps: 6 },
  DE: { now: { "10Y": 2.68, "5Y": 2.31, "1Y": 2.04 }, yearAgo: { "10Y": 2.3, "5Y": 2.15, "1Y": 2.25 }, volBps: 4.5 },
  JP: { now: { "10Y": 1.92, "5Y": 1.32, "1Y": 0.86 }, yearAgo: { "10Y": 1.08, "5Y": 0.72, "1Y": 0.38 }, volBps: 2.5 },
  GB: { now: { "10Y": 4.52, "5Y": 4.08, "1Y": 3.74 }, yearAgo: { "10Y": 4.55, "5Y": 4.32, "1Y": 4.5 }, volBps: 6 },
  FR: { now: { "10Y": 3.52, "5Y": 2.88, "1Y": 2.12 }, yearAgo: { "10Y": 3.15, "5Y": 2.7, "1Y": 2.35 }, volBps: 4.5 },
  IT: { now: { "10Y": 3.48, "5Y": 2.84, "1Y": 2.18 }, yearAgo: { "10Y": 3.52, "5Y": 2.95, "1Y": 2.5 }, volBps: 5 },
  CA: { now: { "10Y": 3.28, "5Y": 2.92, "1Y": 2.52 }, yearAgo: { "10Y": 3.25, "5Y": 3.05, "1Y": 3.2 }, volBps: 5 },
  AU: { now: { "10Y": 4.45, "5Y": 4.02, "1Y": 3.68 }, yearAgo: { "10Y": 4.4, "5Y": 4.0, "1Y": 4.1 }, volBps: 5.5 },
  CN: { now: { "10Y": 1.82, "5Y": 1.6, "1Y": 1.38 }, yearAgo: { "10Y": 1.85, "5Y": 1.6, "1Y": 1.25 }, volBps: 1.5 },
  KR: { now: { "10Y": 3.08, "5Y": 2.86, "1Y": 2.58 }, yearAgo: { "10Y": 2.78, "5Y": 2.7, "1Y": 2.95 }, volBps: 4 },
  CH: { now: { "10Y": 0.32, "5Y": 0.18, "1Y": 0.04 }, yearAgo: { "10Y": 0.3, "5Y": 0.2, "1Y": 0.35 }, volBps: 2.5 },
  ID: { now: { "10Y": 6.28, "5Y": 5.92, "1Y": 5.18 }, yearAgo: { "10Y": 6.98, "5Y": 6.85, "1Y": 6.6 }, volBps: 5 },
};

/** Hari kerja (Senin–Jumat) terakhir ≤ `nowMs`, 00:00 UTC. */
export function lastBusinessDayUtc(nowMs: number): number {
  let t = Math.floor(nowMs / DAY_MS) * DAY_MS;
  for (;;) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) return t;
    t -= DAY_MS;
  }
}

/** Hari kerja ±6 bulan terakhir (naik), berakhir pada hari kerja terakhir. */
export function businessDays(nowMs: number, months = 6): number[] {
  const end = lastBusinessDayUtc(nowMs);
  const startDate = new Date(end);
  startDate.setUTCMonth(startDate.getUTCMonth() - months);
  const out: number[] = [];
  for (let t = startDate.getTime(); t <= end; t += DAY_MS) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(t);
  }
  return out;
}

/**
 * Seri yield harian deterministik: jembatan Brown dari level 6 bulan lalu (setengah jalan menuju
 * level setahun lalu) ke level sekarang, dengan volatilitas harian per negara.
 */
export function syntheticYieldHistory(country: BondCountryCode, tenor: BondTenor, nowMs: number): YieldPoint[] {
  const a = BOND_ANCHORS[country];
  const days = businessDays(nowMs);
  const n = days.length;
  const rand = seededRandom(hashString(`${country}:${tenor}:${days[0]}`));
  const gauss = () => {
    const u = Math.max(rand(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const start = a.now[tenor] + (a.yearAgo[tenor] - a.now[tenor]) * 0.5;
  const vol = (a.volBps / 100) * (tenor === "1Y" ? 0.8 : 1);
  const walk: number[] = [0];
  for (let i = 1; i < n; i++) walk.push(walk[i - 1] + gauss() * vol);
  const drift = walk[n - 1];
  return days.map((t, i) => {
    const frac = n > 1 ? i / (n - 1) : 1;
    const v = start + (a.now[tenor] - start) * frac + walk[i] - drift * frac;
    return { time: t / 1000, value: Math.round(v * 1000) / 1000 };
  });
}

export function fallbackBondRows(nowMs: number): BondYieldRow[] {
  const rows: BondYieldRow[] = [];
  for (const c of BOND_COUNTRIES) {
    for (const tenor of ["10Y", "5Y", "1Y"] as BondTenor[]) {
      rows.push(buildBondRow(c.code, tenor, syntheticYieldHistory(c.code, tenor, nowMs), BOND_ANCHORS[c.code].yearAgo[tenor]));
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Global Economy (GDP & macro telemetry) — perkiraan
// ---------------------------------------------------------------------------

type E = [code: string, iso: string | null, name: string, continent: EconomyRow["continent"], gdp: number | null, cpi: number | null, y10: number | null, policy: number | null];

const ECONOMY: E[] = [
  ["US", "840", "United States", "Americas", 2.0, 2.9, 4.15, 3.75],
  ["CA", "124", "Canada", "Americas", 1.2, 2.2, 3.28, 2.25],
  ["MX", "484", "Mexico", "Americas", 0.6, 3.7, 8.9, 7.0],
  ["BR", "076", "Brazil", "Americas", 2.2, 4.5, 13.6, 15.0],
  ["AR", "032", "Argentina", "Americas", 4.4, 31.0, null, 29.0],
  ["CL", "152", "Chile", "Americas", 2.4, 3.4, 5.6, 4.5],
  ["CO", "170", "Colombia", "Americas", 2.5, 5.1, 11.4, 9.25],
  ["PE", "604", "Peru", "Americas", 3.0, 1.4, 6.2, 4.25],
  ["EU", null, "Euro Area", "Europe", 1.3, 2.1, 2.68, 2.0],
  ["DE", "276", "Germany", "Europe", 0.3, 2.3, 2.68, 2.0],
  ["FR", "250", "France", "Europe", 0.8, 0.9, 3.52, 2.0],
  ["IT", "380", "Italy", "Europe", 0.5, 1.2, 3.48, 2.0],
  ["ES", "724", "Spain", "Europe", 2.8, 3.0, 3.25, 2.0],
  ["NL", "528", "Netherlands", "Europe", 1.5, 3.1, 2.85, 2.0],
  ["GB", "826", "United Kingdom", "Europe", 1.3, 3.6, 4.52, 3.75],
  ["CH", "756", "Switzerland", "Europe", 1.1, 0.0, 0.32, 0.0],
  ["SE", "752", "Sweden", "Europe", 1.6, 0.9, 2.65, 1.75],
  ["NO", "578", "Norway", "Europe", 1.0, 3.1, 4.05, 4.0],
  ["PL", "616", "Poland", "Europe", 3.3, 2.8, 5.35, 4.0],
  ["TR", "792", "Turkey", "Europe", 3.6, 31.0, 31.0, 38.0],
  ["RU", "643", "Russia", "Europe", 0.6, 6.6, 14.3, 16.0],
  ["JP", "392", "Japan", "Asia-Pacific", 1.1, 2.9, 1.92, 0.75],
  ["CN", "156", "China", "Asia-Pacific", 4.8, 0.7, 1.82, 3.0],
  ["IN", "356", "India", "Asia-Pacific", 8.2, 0.7, 6.55, 5.25],
  ["ID", "360", "Indonesia", "Asia-Pacific", 5.0, 2.7, 6.28, 4.75],
  ["KR", "410", "South Korea", "Asia-Pacific", 1.8, 2.4, 3.08, 2.5],
  ["AU", "036", "Australia", "Asia-Pacific", 2.1, 3.8, 4.45, 3.6],
  ["NZ", "554", "New Zealand", "Asia-Pacific", 1.3, 3.0, 4.5, 2.25],
  ["SG", "702", "Singapore", "Asia-Pacific", 4.2, 1.2, 2.1, null],
  ["MY", "458", "Malaysia", "Asia-Pacific", 4.6, 1.4, 3.45, 2.75],
  ["TH", "764", "Thailand", "Asia-Pacific", 1.2, -0.5, 1.65, 1.25],
  ["PH", "608", "Philippines", "Asia-Pacific", 4.0, 1.7, 5.95, 4.5],
  ["VN", "704", "Vietnam", "Asia-Pacific", 8.2, 3.3, 3.95, 4.5],
  ["PK", "586", "Pakistan", "Asia-Pacific", 3.0, 6.1, 11.6, 11.0],
  ["SA", "682", "Saudi Arabia", "Middle East & Africa", 4.8, 2.2, 5.3, 4.5],
  ["AE", "784", "United Arab Emirates", "Middle East & Africa", 4.6, 1.6, 4.6, 3.65],
  ["IL", "376", "Israel", "Middle East & Africa", 2.8, 2.4, 4.1, 4.25],
  ["EG", "818", "Egypt", "Middle East & Africa", 5.3, 12.3, 22.5, 21.0],
  ["ZA", "710", "South Africa", "Middle East & Africa", 2.1, 3.6, 8.9, 6.75],
  ["NG", "566", "Nigeria", "Middle East & Africa", 3.98, 14.5, 15.8, 27.0],
  ["KE", "404", "Kenya", "Middle East & Africa", 4.9, 4.5, 13.2, 9.0],
  ["MA", "504", "Morocco", "Middle East & Africa", 4.0, 0.1, 3.6, 2.25],
  ["IR", "364", "Iran", "Middle East & Africa", 0.3, 45.0, null, null],
];

export const FALLBACK_ECONOMY: EconomyRow[] = ECONOMY.map(([countryCode, isoNumeric, name, continent, gdpYoY, cpiYoY, yield10Y, policyRate]) => ({
  countryCode,
  isoNumeric,
  name,
  continent,
  gdpYoY,
  cpiYoY,
  yield10Y,
  policyRate,
}));

/** Strip "Major economies telemetry" di bawah peta. */
export const MAJOR_ECONOMIES = ["US", "ID", "EU", "JP", "CN", "GB"] as const;

// ---------------------------------------------------------------------------
// Earnings & IPO calendar — data contoh, tanggal relatif minggu berjalan
// ---------------------------------------------------------------------------

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Label kuartal yang dilaporkan: rilis Jan–Mar = Q4 tahun lalu, dst. */
export function reportingPeriod(dateMs: number): string {
  const d = new Date(dateMs);
  const q = Math.floor(d.getUTCMonth() / 3); // kuartal rilis 0..3
  const year = q === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
  return `Q${q === 0 ? 4 : q} ${year}`;
}

type EarnTpl = [dayOffset: number, market: "US" | "IDX", symbol: string, name: string, session: EarningsEvent["session"], est: number, actual: number | null];

/** dayOffset relatif Senin minggu berjalan (−7 = Senin minggu lalu). Actual hanya dipakai bila tanggal sudah lewat. */
const EARNINGS: EarnTpl[] = [
  [-6, "US", "ORCL", "Oracle", "AMC", 1.64, 1.71],
  [-5, "US", "ADBE", "Adobe", "AMC", 5.39, 5.5],
  [-4, "US", "AVGO", "Broadcom", "AMC", 1.86, 1.95],
  [-4, "US", "COST", "Costco", "AMC", 4.27, 4.24],
  [-3, "IDX", "BBRI", "Bank Rakyat Indonesia", "—", 98, 95],
  [1, "US", "MU", "Micron Technology", "AMC", 3.95, 4.21],
  [1, "US", "FDX", "FedEx", "AMC", 4.02, 3.88],
  [2, "US", "NKE", "Nike", "AMC", 0.38, 0.41],
  [3, "US", "KMX", "CarMax", "BMO", 0.38, null],
  [3, "IDX", "TLKM", "Telkom Indonesia", "—", 64, null],
  [4, "US", "PAYX", "Paychex", "BMO", 1.23, null],
  [8, "US", "CCL", "Carnival", "BMO", 0.24, null],
  [9, "IDX", "BBCA", "Bank Central Asia", "—", 116, null],
  [10, "IDX", "ASII", "Astra International", "—", 168, null],
  [10, "US", "GIS", "General Mills", "BMO", 1.02, null],
];

export function fallbackEarnings(nowMs: number): EarningsEvent[] {
  const monday = weekStartUtc(nowMs);
  return EARNINGS.map(([off, market, symbol, name, session, est, act]) => {
    const t = monday + off * DAY_MS;
    // Rilis BMO dianggap pukul 12:00 UTC, AMC 21:00 UTC, IDX 10:00 UTC.
    const releaseAt = t + (session === "BMO" ? 12 : session === "AMC" ? 21 : 10) * 3_600_000;
    const actual = releaseAt <= nowMs ? act : null;
    return {
      date: isoDate(t),
      market,
      symbol,
      name,
      period: reportingPeriod(t),
      session,
      epsEstimate: est,
      epsActual: actual,
      currency: market === "IDX" ? "IDR" : "USD",
      surprisePct: surprisePct(actual, est),
    };
  });
}

type IpoTpl = [symbol: string, name: string, market: "US" | "IDX", exchange: string, status: IpoEvent["status"], dayOffset: number | null, low: number | null, high: number | null, final: number | null, sharesM: number | null, sector: string];

/** Nama perusahaan IPO adalah CONTOH fiktif. */
const IPOS: IpoTpl[] = [
  ["NWRB", "Northwind Robotics (contoh)", "US", "NASDAQ", "Priced", -4, 18, 20, 21, 12.5, "Industrials"],
  ["HGRD", "Helios Grid Storage (contoh)", "US", "NYSE", "Priced", -2, 24, 27, 25, 20, "Utilities"],
  ["NPLS", "PT Nusantara Pangan Lestari Tbk (contoh)", "IDX", "IDX", "Priced", -1, 180, 230, 210, 1_250, "Consumer Staples"],
  ["CBHA", "Cobalt Health AI (contoh)", "US", "NASDAQ", "Upcoming", 2, 15, 17, null, 9, "Health Care"],
  ["SDID", "PT Sinar Data Indonesia Tbk (contoh)", "IDX", "IDX", "Upcoming", 3, 340, 420, null, 800, "Technology"],
  ["BLKC", "PT Bahari Logistik Kencana Tbk (contoh)", "IDX", "IDX", "Upcoming", 9, 120, 150, null, 1_500, "Industrials"],
  ["LUMP", "Lumen Payments (contoh)", "US", "NYSE", "Upcoming", 10, 30, 34, null, 15, "Financials"],
  ["QSEC", "Quarry Security (contoh)", "US", "NASDAQ", "Filed", null, null, null, null, null, "Technology"],
  ["HETB", "PT Hijau Energi Terbarukan Tbk (contoh)", "IDX", "IDX", "Filed", null, null, null, null, null, "Energy"],
  ["ORBT", "Orbital Freight (contoh)", "US", "NYSE", "Filed", null, null, null, null, null, "Industrials"],
];

export function fallbackIpos(nowMs: number): IpoEvent[] {
  const monday = weekStartUtc(nowMs);
  return IPOS.map(([symbol, name, market, exchange, status, off, low, high, final, shares, sector]) => ({
    symbol,
    name,
    market,
    exchange,
    status,
    date: off === null ? null : isoDate(monday + off * DAY_MS),
    priceLow: low,
    priceHigh: high,
    priceFinal: status === "Priced" ? final : null,
    currency: market === "IDX" ? "IDR" : "USD",
    sharesOfferedM: shares,
    sector,
  }));
}

// ---------------------------------------------------------------------------
// Economic calendar — template per minggu, nilai contoh
// ---------------------------------------------------------------------------

type EvTpl = [day: number, hhmm: string, country: CalendarCountry, event: string, impact: EventImpact, unit: string, previous: number | null, consensus: number | null, actual: number | null, polarity?: 1 | -1];

const WEEK_TEMPLATES: Record<CalendarWeek, EvTpl[]> = {
  lastWeek: [
    [0, "01:45", "CN", "Caixin Manufacturing PMI", "MEDIUM", "", 50.6, 50.4, 50.9],
    [0, "15:00", "US", "ISM Manufacturing PMI", "HIGH", "", 48.7, 48.9, 48.2],
    [1, "04:00", "ID", "Inflation Rate YoY", "HIGH", "%", 2.86, 2.75, 2.72],
    [1, "10:00", "EU", "Inflation Rate YoY Flash", "HIGH", "%", 2.1, 2.1, 2.2],
    [2, "07:00", "ID", "Consumer Confidence", "LOW", "", 121.2, 120.5, 124.0],
    [2, "13:15", "US", "ADP Employment Change", "MEDIUM", "K", 47, 40, 29],
    [2, "15:00", "US", "ISM Services PMI", "HIGH", "", 52.4, 52.0, 52.6],
    [3, "00:30", "AU", "Trade Balance", "MEDIUM", "B", 4.38, 4.1, 5.02],
    [3, "07:00", "DE", "Factory Orders MoM", "LOW", "%", 1.1, 0.4, -0.2],
    [3, "13:30", "US", "Initial Jobless Claims", "MEDIUM", "K", 216, 220, 224, -1],
    [4, "07:00", "GB", "GDP MoM", "MEDIUM", "%", -0.1, 0.1, 0.1],
    [4, "13:30", "US", "Non Farm Payrolls", "HIGH", "K", 119, 50, 64],
    [4, "13:30", "US", "Unemployment Rate", "HIGH", "%", 4.4, 4.5, 4.6, -1],
    [4, "23:30", "JP", "Household Spending YoY", "LOW", "%", -3.0, -1.0, -1.4],
  ],
  thisWeek: [
    [0, "02:00", "CN", "Industrial Production YoY", "MEDIUM", "%", 4.9, 5.0, 4.8],
    [0, "02:00", "CN", "Retail Sales YoY", "MEDIUM", "%", 2.9, 2.8, 1.3],
    [0, "04:00", "ID", "Balance of Trade", "MEDIUM", "B", 2.4, 3.1, 3.2],
    [1, "07:20", "ID", "BI Rate Decision", "HIGH", "%", 4.75, 4.75, 4.75],
    [1, "10:00", "DE", "ZEW Economic Sentiment", "MEDIUM", "", 38.5, 40.0, 45.8],
    [1, "13:30", "US", "Retail Sales MoM", "HIGH", "%", 0.2, 0.3, 0.6],
    [1, "23:30", "AU", "Westpac Consumer Confidence", "LOW", "", 92.1, 93.0, 94.5],
    [2, "07:00", "GB", "Inflation Rate YoY", "HIGH", "%", 3.6, 3.5, 3.4],
    [2, "19:00", "US", "FOMC Interest Rate Decision", "HIGH", "%", 3.75, 3.5, 3.5],
    [3, "03:00", "JP", "BoJ Interest Rate Decision", "HIGH", "%", 0.75, 0.75, 0.75],
    [3, "12:00", "GB", "BoE Interest Rate Decision", "HIGH", "%", 3.75, 3.75, 3.75],
    [3, "13:15", "EU", "ECB Interest Rate Decision", "HIGH", "%", 2.0, 2.0, 2.0],
    [3, "13:30", "US", "Initial Jobless Claims", "MEDIUM", "K", 224, 221, 230, -1],
    [4, "00:01", "GB", "GfK Consumer Confidence", "LOW", "", -19, -18, -17],
    [4, "13:30", "US", "Core PCE Price Index YoY", "HIGH", "%", 2.8, 2.8, 2.9],
    [4, "15:00", "US", "Michigan Consumer Sentiment", "MEDIUM", "", 53.3, 53.0, 52.1],
  ],
  nextWeek: [
    [0, "09:00", "EU", "M3 Money Supply YoY", "LOW", "%", 2.8, 2.9, null],
    [0, "15:00", "US", "Pending Home Sales MoM", "MEDIUM", "%", 1.9, 1.0, null],
    [1, "07:00", "GB", "Nationwide Housing Prices MoM", "LOW", "%", -0.4, 0.1, null],
    [1, "13:00", "DE", "Inflation Rate YoY Prel", "HIGH", "%", 2.3, 2.2, null],
    [1, "15:00", "US", "CB Consumer Confidence", "HIGH", "", 92.9, 93.5, null],
    [1, "19:00", "US", "FOMC Minutes", "HIGH", "", null, null, null],
    [2, "00:30", "AU", "Private Sector Credit MoM", "LOW", "%", 0.6, 0.6, null],
    [2, "01:30", "CN", "NBS Manufacturing PMI", "HIGH", "", 49.2, 49.4, null],
    [2, "08:00", "ID", "M2 Money Supply YoY", "LOW", "%", 7.6, 7.8, null],
    [2, "13:30", "US", "Initial Jobless Claims", "MEDIUM", "K", 221, 223, null, -1],
    [4, "23:30", "JP", "Tokyo Core CPI YoY", "HIGH", "%", 2.8, 2.6, null],
  ],
};

const WEEK_OFFSET: Record<CalendarWeek, number> = { lastWeek: -7, thisWeek: 0, nextWeek: 7 };

export function fallbackEconomicCalendar(nowMs: number): Record<CalendarWeek, EconomicEvent[]> {
  const monday = weekStartUtc(nowMs);
  const build = (week: CalendarWeek): EconomicEvent[] =>
    WEEK_TEMPLATES[week].map(([day, hhmm, country, event, impact, unit, previous, consensus, act, polarity = 1], i) => {
      const [hh, mm] = hhmm.split(":").map(Number);
      const t = monday + (WEEK_OFFSET[week] + day) * DAY_MS + (hh * 60 + mm) * 60_000;
      const actual = t <= nowMs ? act : null;
      return {
        id: `${week}-${i}`,
        utcTime: new Date(t).toISOString(),
        country,
        event,
        impact,
        unit,
        previous,
        consensus,
        actual,
        surprisePct: surprisePct(actual, consensus),
        verdict: verdictOf(actual, consensus, polarity),
      };
    });
  return { lastWeek: build("lastWeek"), thisWeek: build("thisWeek"), nextWeek: build("nextWeek") };
}
