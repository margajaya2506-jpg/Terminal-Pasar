/** Tipe modul Macro & Calendars (Fase 6). */

export type BondTenor = "10Y" | "5Y" | "1Y";
export const BOND_TENORS: BondTenor[] = ["10Y", "5Y", "1Y"];

/** 12 negara Global Government Bond Yields. */
export type BondCountryCode = "US" | "DE" | "JP" | "GB" | "FR" | "IT" | "CA" | "AU" | "CN" | "KR" | "CH" | "ID";
export type BondRegion = "Americas" | "Europe" | "Asia-Pacific";

export interface BondCountry {
  code: BondCountryCode;
  name: string;
  region: BondRegion;
  /** Warna garis stabil untuk overlay. */
  color: string;
}

export interface YieldPoint {
  /** Unix detik (00:00 UTC hari tersebut). */
  time: number;
  value: number;
}

export interface BondYieldRow {
  country: BondCountryCode;
  tenor: BondTenor;
  /** Yield terakhir (%). */
  yield: number;
  /** Perubahan 1 hari dalam basis poin. */
  chg1dBps: number;
  /** Perubahan relatif level yield (%), null bila basis terlalu dekat nol. */
  chg1mPct: number | null;
  chg3mPct: number | null;
  chg1yPct: number | null;
  /** Seri harian ±6 bulan untuk grafik overlay. */
  history: YieldPoint[];
}

export type Continent = "Asia-Pacific" | "Europe" | "Americas" | "Middle East & Africa";
export const CONTINENTS: Continent[] = ["Asia-Pacific", "Europe", "Americas", "Middle East & Africa"];

export interface EconomyRow {
  /** ISO 3166-1 alpha-2 (EU = kawasan euro). */
  countryCode: string;
  /** ISO 3166-1 numerik untuk peta (null untuk agregat seperti EU). */
  isoNumeric: string | null;
  name: string;
  continent: Continent;
  gdpYoY: number | null;
  cpiYoY: number | null;
  yield10Y: number | null;
  policyRate: number | null;
}

export interface EarningsEvent {
  /** Tanggal rilis (YYYY-MM-DD, zona bursa). */
  date: string;
  market: "US" | "IDX";
  symbol: string;
  name: string;
  period: string;
  /** BMO = sebelum pasar buka, AMC = setelah tutup. */
  session: "BMO" | "AMC" | "—";
  epsEstimate: number | null;
  epsActual: number | null;
  /** Mata uang angka EPS. */
  currency: "USD" | "IDR";
  /** Surprise EPS (%) bila actual tersedia. */
  surprisePct: number | null;
}

export type IpoStatus = "Upcoming" | "Priced" | "Filed";
export const IPO_STATUSES: IpoStatus[] = ["Upcoming", "Priced", "Filed"];

export interface IpoEvent {
  symbol: string;
  name: string;
  market: "US" | "IDX";
  exchange: string;
  status: IpoStatus;
  /** Tanggal listing/pricing (YYYY-MM-DD), null bila belum dijadwalkan. */
  date: string | null;
  priceLow: number | null;
  priceHigh: number | null;
  /** Harga final bila sudah priced. */
  priceFinal: number | null;
  currency: "USD" | "IDR";
  sharesOfferedM: number | null;
  sector: string;
}

export type CalendarCountry = "US" | "ID" | "EU" | "DE" | "JP" | "GB" | "CN" | "AU";
export const CALENDAR_COUNTRIES: CalendarCountry[] = ["US", "ID", "EU", "DE", "JP", "GB", "CN", "AU"];
export type EventImpact = "HIGH" | "MEDIUM" | "LOW";
export const EVENT_IMPACTS: EventImpact[] = ["HIGH", "MEDIUM", "LOW"];
export type Verdict = "BEAT" | "INLINE" | "MISS" | "PENDING";
export type CalendarWeek = "lastWeek" | "thisWeek" | "nextWeek";
export const CALENDAR_WEEKS: CalendarWeek[] = ["lastWeek", "thisWeek", "nextWeek"];

export interface EconomicEvent {
  id: string;
  /** ISO 8601 UTC. */
  utcTime: string;
  country: CalendarCountry;
  event: string;
  impact: EventImpact;
  /** Satuan tampilan, mis. "%", "K", "B". */
  unit: string;
  previous: number | null;
  consensus: number | null;
  actual: number | null;
  /** (actual − consensus) / |consensus| × 100; null bila belum rilis atau consensus 0. */
  surprisePct: number | null;
  verdict: Verdict;
}

export type MacroStatus = "live" | "partial" | "mock";

export interface MacroResponse {
  status: MacroStatus;
  updatedAt: string;
  /** Sumber per blok: "fallback" atau id adapter (worldbank, fred). */
  sources: { bonds: string; economy: string; earnings: string; ipo: string; economicCalendar: string };
  bonds: { countries: BondCountry[]; rows: BondYieldRow[] };
  economy: EconomyRow[];
  earnings: EarningsEvent[];
  ipos: IpoEvent[];
  economicCalendar: Record<CalendarWeek, EconomicEvent[]>;
}
