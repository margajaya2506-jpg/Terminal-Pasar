/**
 * SMC Structure Lab (v1.5): deteksi struktur ICT / Smart Money Concepts yang murni deterministik.
 *
 * - Market structure: BOS / CHoCH dari swing pivot terkonfirmasi (5 kiri, 3 kanan) dan close candle (bukan wick).
 * - Fair Value Gap (FVG) 3 candle dengan lebar minimal 0,25 × ATR(14) dan mitigasi di 50% (CE).
 * - Order Block (OB): candle berlawanan terakhir sebelum candle pemecah struktur yang ber-displacement.
 * - Dealing range 40 bar: Premium / Discount / Equilibrium + zona OTE (Optimal Trade Entry).
 *
 * Nol look-ahead: setiap keputusan di bar i hanya memakai bar 0..i. Pivot pada indeks p baru dipakai sejak p + 3,
 * sehingga hasil untuk bar k identik walau bar sesudah k dipotong. Hanya untuk riset, bukan sinyal pasti.
 */
import type { OhlcBar } from "@/data/types";
import { atr } from "@/lib/ta/indicators";

export const PIVOT_LEFT = 5;
export const PIVOT_RIGHT = 3;
export const FVG_MIN_ATR = 0.25;
export const OB_DISPLACEMENT_ATR = 1.2;
export const MAX_STRUCTURE_EVENTS = 12;
export const MAX_ACTIVE_FVG_PER_SIDE = 3;
export const MAX_ACTIVE_OB_PER_SIDE = 2;
/** Panjang dealing range (bar terakhir) untuk Premium / Discount / OTE. */
export const DEALING_RANGE_BARS = 40;
/** Jumlah bar mundur maksimum dari i − 1 untuk mencari candle Order Block. */
export const OB_LOOKBACK = 8;
/** Bar minimum agar analisis bermakna. */
export const SMC_MIN_BARS = 20;
export const SMC_DISCLAIMER = "Deteksi struktur ICT/SMC deterministik untuk riset objektif, bukan sinyal pasti.";

export type SmcTrend = "BULLISH" | "BEARISH" | "NEUTRAL";
export type SmcZoneKind = "BULLISH" | "BEARISH";

export interface StructureEvent {
  kind: "BOS" | "CHoCH";
  direction: SmcZoneKind;
  pivotIndex: number;
  pivotTime: number;
  breakIndex: number;
  breakTime: number;
  price: number;
}

export interface FvgZone {
  direction: SmcZoneKind;
  startIndex: number;
  startTime: number;
  bottom: number;
  top: number;
  ce: number;
  mitigated: boolean;
  mitigatedIndex: number | null;
}

export interface OrderBlockZone {
  direction: SmcZoneKind;
  startIndex: number;
  startTime: number;
  bottom: number;
  top: number;
  mitigated: boolean;
  invalidated: boolean;
}

export interface DealingRange {
  high: number;
  low: number;
  equilibrium: number;
  positionPct: number;
  zone: "PREMIUM" | "DISCOUNT" | "EQUILIBRIUM";
  oteBottom: number;
  oteTop: number;
  oteSweetSpot: number;
}

export interface SmcAnalysis {
  trend: SmcTrend;
  structures: StructureEvent[];
  activeFvgs: FvgZone[];
  activeObs: OrderBlockZone[];
  dealingRange: DealingRange | null;
}

/** Hasil pindai lengkap (tanpa batas jumlah) untuk uji nol look-ahead dan pemakaian lanjutan. */
export interface SmcScan {
  trend: SmcTrend;
  structures: StructureEvent[];
  fvgs: FvgZone[];
  orderBlocks: OrderBlockZone[];
}

interface Pivot {
  index: number;
  price: number;
  broken: boolean;
}

/** Swing high pada p: high[p] > semua high 5 bar kiri dan ≥ semua high 3 bar kanan (yang sama tinggi: pivot pertama). */
function isSwingHigh(bars: readonly OhlcBar[], p: number): boolean {
  const h = bars[p].high;
  for (let k = p - PIVOT_LEFT; k < p; k++) if (bars[k].high >= h) return false;
  for (let k = p + 1; k <= p + PIVOT_RIGHT; k++) if (bars[k].high > h) return false;
  return true;
}

/** Cerminan swing high untuk swing low. */
function isSwingLow(bars: readonly OhlcBar[], p: number): boolean {
  const l = bars[p].low;
  for (let k = p - PIVOT_LEFT; k < p; k++) if (bars[k].low <= l) return false;
  for (let k = p + 1; k <= p + PIVOT_RIGHT; k++) if (bars[k].low < l) return false;
  return true;
}

/**
 * Pindai seluruh bar satu kali (kiri → kanan). Status mitigasi/invalidasi zona mencerminkan bar terakhir input,
 * sehingga memotong bar sesudah k menghasilkan status "per bar k".
 */
export function scanSmcStructure(bars: readonly OhlcBar[]): SmcScan {
  const atr14 = atr(bars, 14);
  const structures: StructureEvent[] = [];
  const fvgs: FvgZone[] = [];
  const orderBlocks: OrderBlockZone[] = [];
  let trend: SmcTrend = "NEUTRAL";
  let lastSH: Pivot | null = null;
  let lastSL: Pivot | null = null;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];

    // 1) Mitigasi / invalidasi zona yang terbentuk sebelum bar i.
    for (const z of fvgs) {
      if (z.mitigated || z.startIndex >= i) continue;
      if (z.direction === "BULLISH" ? b.low <= z.ce : b.high >= z.ce) {
        z.mitigated = true;
        z.mitigatedIndex = i;
      }
    }
    for (const ob of orderBlocks) {
      // OB yang lahir di bar i baru dibuat di langkah 3, jadi pengecekan selalu mulai bar sesudah bar pemecah.
      if (ob.mitigated && ob.invalidated) continue;
      if (ob.direction === "BULLISH") {
        if (!ob.invalidated && b.close < ob.bottom) ob.invalidated = true;
        if (!ob.mitigated && b.low <= ob.top) ob.mitigated = true;
      } else {
        if (!ob.invalidated && b.close > ob.top) ob.invalidated = true;
        if (!ob.mitigated && b.high >= ob.bottom) ob.mitigated = true;
      }
    }

    // 2) Konfirmasi pivot p = i − 3 (baru diketahui di bar i).
    const p = i - PIVOT_RIGHT;
    if (p >= PIVOT_LEFT) {
      if (isSwingHigh(bars, p)) lastSH = { index: p, price: bars[p].high, broken: false };
      if (isSwingLow(bars, p)) lastSL = { index: p, price: bars[p].low, broken: false };
    }

    // 3) BOS / CHoCH dari close bar i (pertama kali pivot ditembus).
    const a = atr14[i];
    const displaced = a !== null && Math.abs(b.close - b.open) >= OB_DISPLACEMENT_ATR * a;
    const record = (piv: Pivot, direction: SmcZoneKind) => {
      piv.broken = true;
      const opposite: SmcTrend = direction === "BULLISH" ? "BEARISH" : "BULLISH";
      structures.push({
        kind: trend === opposite ? "CHoCH" : "BOS",
        direction,
        pivotIndex: piv.index,
        pivotTime: bars[piv.index].time,
        breakIndex: i,
        breakTime: b.time,
        price: piv.price,
      });
      trend = direction;
      if (!displaced) return;
      // Order Block: candle berlawanan terakhir dalam 8 bar mundur dari i − 1.
      for (let k = i - 1; k >= Math.max(0, i - OB_LOOKBACK); k--) {
        const c = bars[k];
        const wanted = direction === "BULLISH" ? c.close < c.open : c.close > c.open;
        if (!wanted) continue;
        const ob: OrderBlockZone = { direction, startIndex: k, startTime: c.time, bottom: c.low, top: c.high, mitigated: false, invalidated: false };
        orderBlocks.push(ob);
        break;
      }
    };
    if (lastSH && !lastSH.broken && b.close > lastSH.price) record(lastSH, "BULLISH");
    if (lastSL && !lastSL.broken && b.close < lastSL.price) record(lastSL, "BEARISH");

    // 4) Fair Value Gap 3 candle (bar i − 2, i − 1, i).
    if (i >= 2 && a !== null) {
      const prev2 = bars[i - 2];
      if (b.low > prev2.high && b.low - prev2.high >= FVG_MIN_ATR * a) {
        fvgs.push({ direction: "BULLISH", startIndex: i, startTime: b.time, bottom: prev2.high, top: b.low, ce: (b.low + prev2.high) / 2, mitigated: false, mitigatedIndex: null });
      } else if (b.high < prev2.low && prev2.low - b.high >= FVG_MIN_ATR * a) {
        fvgs.push({ direction: "BEARISH", startIndex: i, startTime: b.time, bottom: b.high, top: prev2.low, ce: (b.high + prev2.low) / 2, mitigated: false, mitigatedIndex: null });
      }
    }
  }
  return { trend, structures, fvgs, orderBlocks };
}

/** n zona terbaru per arah (urutan waktu dipertahankan). */
function latestPerSide<T extends { direction: SmcZoneKind; startIndex: number }>(zones: readonly T[], n: number): T[] {
  const pick = (d: SmcZoneKind) => zones.filter((z) => z.direction === d).slice(-n);
  return [...pick("BULLISH"), ...pick("BEARISH")].sort((x, y) => x.startIndex - y.startIndex);
}

/** Dealing range dari 40 bar terakhir (atau semua bar bila kurang). */
export function computeDealingRange(bars: readonly OhlcBar[], trend: SmcTrend): DealingRange | null {
  if (bars.length === 0) return null;
  const win = bars.slice(-DEALING_RANGE_BARS);
  let high = -Infinity;
  let low = Infinity;
  for (const b of win) {
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
  }
  const range = high - low;
  const lastClose = bars[bars.length - 1].close;
  const equilibrium = (high + low) / 2;
  const positionPct = range > 0 ? ((lastClose - low) / range) * 100 : 50;
  const zone = lastClose < equilibrium ? "DISCOUNT" : lastClose > equilibrium ? "PREMIUM" : "EQUILIBRIUM";
  // OTE mengikuti tren: Bearish → jual di Premium (61,8–79%), Bullish/Neutral → beli di Discount (21–38,2%).
  const [lo, hi, sweet] = trend === "BEARISH" ? [0.618, 0.79, 0.705] : [0.21, 0.382, 0.295];
  return { high, low, equilibrium, positionPct, zone, oteBottom: low + lo * range, oteTop: low + hi * range, oteSweetSpot: low + sweet * range };
}

/** Analisis SMC lengkap untuk bar yang sedang tampil (null bila kurang dari 20 bar). */
export function analyzeSmcStructure(bars: readonly OhlcBar[]): SmcAnalysis | null {
  if (bars.length < SMC_MIN_BARS) return null;
  const scan = scanSmcStructure(bars);
  return {
    trend: scan.trend,
    structures: scan.structures.slice(-MAX_STRUCTURE_EVENTS),
    activeFvgs: latestPerSide(
      scan.fvgs.filter((z) => !z.mitigated),
      MAX_ACTIVE_FVG_PER_SIDE,
    ),
    activeObs: latestPerSide(
      scan.orderBlocks.filter((z) => !z.mitigated && !z.invalidated),
      MAX_ACTIVE_OB_PER_SIDE,
    ),
    dealingRange: computeDealingRange(bars, scan.trend),
  };
}

const TREND_LABEL: Record<SmcTrend, string> = { BULLISH: "Bullish", BEARISH: "Bearish", NEUTRAL: "Neutral" };
const ZONE_LABEL: Record<DealingRange["zone"], string> = { PREMIUM: "Premium", DISCOUNT: "Discount", EQUILIBRIUM: "Equilibrium" };

/** Teks pill HUD, mis. "SMC · Bullish · Discount (34%)". */
export function formatSmcPill(a: SmcAnalysis): string {
  const head = `SMC · ${TREND_LABEL[a.trend]}`;
  const dr = a.dealingRange;
  return dr ? `${head} · ${ZONE_LABEL[dr.zone]} (${Math.round(dr.positionPct)}%)` : head;
}

/** Tooltip pill HUD: tren, struktur terakhir, OB & FVG aktif, posisi di dealing range, disclaimer. */
export function smcPillTitle(a: SmcAnalysis): string {
  const count = (zones: readonly { direction: SmcZoneKind }[], d: SmcZoneKind) => zones.filter((z) => z.direction === d).length;
  const last = a.structures[a.structures.length - 1];
  const lines = [
    `Tren SMC: ${TREND_LABEL[a.trend]}${last ? ` (terakhir: ${last.kind} ${TREND_LABEL[last.direction]})` : ""}`,
    `OB aktif: ${a.activeObs.length} (${count(a.activeObs, "BULLISH")} bullish, ${count(a.activeObs, "BEARISH")} bearish)`,
    `FVG aktif: ${a.activeFvgs.length} (${count(a.activeFvgs, "BULLISH")} bullish, ${count(a.activeFvgs, "BEARISH")} bearish)`,
  ];
  const dr = a.dealingRange;
  if (dr) lines.push(`Posisi ${Math.round(dr.positionPct)}% di dealing range ${DEALING_RANGE_BARS} bar (${ZONE_LABEL[dr.zone]}); OTE ${a.trend === "BEARISH" ? "61,8–79%" : "21–38,2%"}`);
  lines.push(SMC_DISCLAIMER);
  return lines.join("\n");
}
