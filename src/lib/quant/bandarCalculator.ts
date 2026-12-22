/**
 * Kalkulator broker summary (bandarmologi manual). Pure TypeScript.
 * Input: tabel Broker, BuyVal, BuyAvg, SellVal, SellAvg (paste dari aplikasi sekuritas atau CSV).
 * Tipe `BrokerSummarySnapshot` sengaja netral agar mudah diisi dari feed API eksternal nanti.
 */

import { roundToTick } from "./ticks";

export interface BrokerRow {
  broker: string;
  /** Nilai beli (Rp atau mata uang aset). */
  buyVal: number;
  buyAvg: number;
  sellVal: number;
  sellAvg: number;
}

export interface BrokerSummarySnapshot {
  symbol: string;
  /** Tanggal/rentang data (bebas, mis. "2026-12-22" atau "1W"). */
  period?: string;
  rows: BrokerRow[];
  source?: "manual" | "api";
}

export type BandarStatus = "BIG ACCUMULATION" | "NORMAL ACCUMULATION" | "NEUTRAL" | "NORMAL DISTRIBUTION" | "BIG DISTRIBUTION";

export interface BrokerNet {
  broker: string;
  netVal: number;
  buyVal: number;
  sellVal: number;
  buyAvg: number;
  sellAvg: number;
}

export interface BandarAnalysis {
  brokers: BrokerNet[];
  topBuyers: BrokerNet[];
  topSellers: BrokerNet[];
  totalBuyVal: number;
  totalSellVal: number;
  /** Jumlah net buy semua broker net buyer (= |total net sell|). */
  totalNetBuy: number;
  /** % net buy Top 1/3/5 buyer terhadap total net buy. */
  top1Pct: number;
  top3Pct: number;
  top5Pct: number;
  /** Net Top 3 buyer − |net Top 3 seller|, ÷ total nilai beli, %. Positif = akumulasi. */
  top3NetRatioPct: number;
  status: BandarStatus;
  /** Rata-rata tertimbang harga beli Top 3 buyer (estimasi harga rata-rata bandar). */
  bandarAvg: number | null;
  /** (harga sekarang − rata-rata bandar) ÷ rata-rata bandar, %. */
  priceVsBandarPct: number | null;
}

const NUM = /^[-+]?[\d.,]+(?:[kKmMbB]|jt|JT|rb|RB)?$/;

/** Angka gaya Indonesia/Inggris: "1.234.567", "1,234,567.5", "12,5", "3.4B", "250M", "1,2jt". */
export function parseNumber(raw: string): number | null {
  let s = raw.trim().replace(/^Rp\s*/i, "").replace(/\s/g, "");
  if (!s || !NUM.test(s)) return null;
  let mult = 1;
  const suf = s.match(/(jt|JT|rb|RB|[kKmMbB])$/)?.[1];
  if (suf) {
    mult = { k: 1e3, K: 1e3, rb: 1e3, RB: 1e3, m: 1e6, M: 1e6, jt: 1e6, JT: 1e6, b: 1e9, B: 1e9 }[suf] ?? 1;
    s = s.slice(0, -suf.length);
  }
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Pemisah desimal = yang muncul terakhir.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    s = parts.length > 2 || parts[parts.length - 1].length === 3 ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (lastDot >= 0) {
    const parts = s.split(".");
    if (parts.length > 2 || (parts[parts.length - 1].length === 3 && !suf)) s = s.replace(/\./g, "");
  }
  const n = Number(s) * mult;
  return Number.isFinite(n) ? n : null;
}

const HEADER = /broker|kode|buy|beli|sell|jual/i;

/**
 * Parse teks paste/CSV. Pemisah: tab, `;`, `|`, koma (bila bukan pemisah angka), atau spasi beruntun.
 * Baris header (mengandung Broker/Buy/Sell) dan baris yang tidak lengkap dilewati.
 */
export function parseBrokerSummary(text: string): { rows: BrokerRow[]; skipped: number } {
  const rows: BrokerRow[] = [];
  let skipped = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let cells: string[];
    if (line.includes("\t")) cells = line.split("\t");
    else if (line.includes(";")) cells = line.split(";");
    else if (line.includes("|")) cells = line.split("|");
    else if (/,\s/.test(line) || (line.match(/,/g)?.length ?? 0) === 4) cells = line.split(",");
    else cells = line.split(/\s{2,}|\s+(?=\S)/);
    cells = cells.map((c) => c.trim()).filter((c) => c !== "");
    if (cells.length < 5) {
      if (!HEADER.test(line)) skipped++;
      continue;
    }
    const [broker, ...nums] = cells;
    const vals = nums.slice(0, 4).map(parseNumber);
    if (!/^[A-Za-z0-9]{1,6}$/.test(broker) || vals.some((v) => v === null || v < 0)) {
      if (!HEADER.test(line)) skipped++;
      continue;
    }
    const [buyVal, buyAvg, sellVal, sellAvg] = vals as number[];
    rows.push({ broker: broker.toUpperCase(), buyVal, buyAvg, sellVal, sellAvg });
  }
  return { rows, skipped };
}

/** Gabungkan baris broker yang sama (avg tertimbang nilai). */
function mergeRows(rows: readonly BrokerRow[]): BrokerNet[] {
  const map = new Map<string, { buyVal: number; sellVal: number; buyW: number; sellW: number }>();
  for (const r of rows) {
    const m = map.get(r.broker) ?? { buyVal: 0, sellVal: 0, buyW: 0, sellW: 0 };
    m.buyVal += r.buyVal;
    m.sellVal += r.sellVal;
    m.buyW += r.buyVal * r.buyAvg;
    m.sellW += r.sellVal * r.sellAvg;
    map.set(r.broker, m);
  }
  return [...map.entries()].map(([broker, m]) => ({
    broker,
    buyVal: m.buyVal,
    sellVal: m.sellVal,
    buyAvg: m.buyVal > 0 ? m.buyW / m.buyVal : 0,
    sellAvg: m.sellVal > 0 ? m.sellW / m.sellVal : 0,
    netVal: m.buyVal - m.sellVal,
  }));
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Ambang status dari rasio net Top 3 (buyer − seller) terhadap total nilai beli. */
export const BANDAR_BIG_PCT = 20;
export const BANDAR_NORMAL_PCT = 5;

export function analyzeBrokerSummary(snapshot: BrokerSummarySnapshot | readonly BrokerRow[], currentPrice?: number | null): BandarAnalysis {
  const rows = Array.isArray(snapshot) ? (snapshot as BrokerRow[]) : (snapshot as BrokerSummarySnapshot).rows;
  const brokers = mergeRows(rows).sort((a, b) => b.netVal - a.netVal);
  const buyers = brokers.filter((b) => b.netVal > 0);
  const sellers = brokers.filter((b) => b.netVal < 0).sort((a, b) => a.netVal - b.netVal);
  const totalBuyVal = brokers.reduce((a, b) => a + b.buyVal, 0);
  const totalSellVal = brokers.reduce((a, b) => a + b.sellVal, 0);
  const totalNetBuy = buyers.reduce((a, b) => a + b.netVal, 0);
  const share = (n: number) => (totalNetBuy > 0 ? r2((buyers.slice(0, n).reduce((a, b) => a + b.netVal, 0) / totalNetBuy) * 100) : 0);
  const top3Buy = buyers.slice(0, 3).reduce((a, b) => a + b.netVal, 0);
  const top3Sell = Math.abs(sellers.slice(0, 3).reduce((a, b) => a + b.netVal, 0));
  const top3NetRatioPct = totalBuyVal > 0 ? r2(((top3Buy - top3Sell) / totalBuyVal) * 100) : 0;
  const status: BandarStatus =
    top3NetRatioPct >= BANDAR_BIG_PCT
      ? "BIG ACCUMULATION"
      : top3NetRatioPct >= BANDAR_NORMAL_PCT
        ? "NORMAL ACCUMULATION"
        : top3NetRatioPct <= -BANDAR_BIG_PCT
          ? "BIG DISTRIBUTION"
          : top3NetRatioPct <= -BANDAR_NORMAL_PCT
            ? "NORMAL DISTRIBUTION"
            : "NEUTRAL";
  // Rata-rata bandar: harga beli rata-rata Top 3 net buyer, tertimbang nilai beli.
  const top3 = buyers.slice(0, 3).filter((b) => b.buyVal > 0 && b.buyAvg > 0);
  const w = top3.reduce((a, b) => a + b.buyVal, 0);
  const avgRaw = w > 0 ? top3.reduce((a, b) => a + b.buyVal * b.buyAvg, 0) / w : null;
  const bandarAvg = avgRaw === null ? null : r2(avgRaw);
  const priceVsBandarPct = avgRaw && currentPrice && currentPrice > 0 ? r2(((currentPrice - avgRaw) / avgRaw) * 100) : null;
  return {
    brokers,
    topBuyers: buyers.slice(0, 5),
    topSellers: sellers.slice(0, 5),
    totalBuyVal,
    totalSellVal,
    totalNetBuy,
    top1Pct: share(1),
    top3Pct: share(3),
    top5Pct: share(5),
    top3NetRatioPct,
    status,
    bandarAvg,
    priceVsBandarPct,
  };
}

/** Contoh data fiktif untuk uji cepat (bukan data broker sungguhan). */
export const SAMPLE_BBCA_BROKER_SUMMARY = `Broker\tBuyVal\tBuyAvg\tSellVal\tSellAvg
BK\t185.400.000.000\t9.125\t62.100.000.000\t9.140
AK\t142.750.000.000\t9.110\t48.300.000.000\t9.150
ZP\t98.200.000.000\t9.095\t71.900.000.000\t9.120
YU\t40.600.000.000\t9.130\t55.800.000.000\t9.135
CC\t35.100.000.000\t9.140\t120.000.000.000\t9.130
KZ\t22.900.000.000\t9.150\t80.000.000.000\t9.125
YP\t18.300.000.000\t9.120\t49.250.000.000\t9.115
PD\t12.500.000.000\t9.135\t68.400.000.000\t9.110`;

/** Harga patokan contoh `SAMPLE_BBCA_BROKER_SUMMARY` (BuyAvg broker teratas). */
export const SAMPLE_REFERENCE_PRICE = 9_125;

const formatIdxInt = (n: number) => Math.round(n).toLocaleString("id-ID", { maximumFractionDigits: 0 });

/**
 * Contoh broker summary yang kolom BuyAvg & SellAvg-nya diskalakan ke `referencePrice`
 * (dibulatkan ke fraksi BEI). Tanpa harga valid, kembali ke contoh asli berpatokan 9.125.
 * BuyVal/SellVal tidak berubah sehingga status akumulasi/distribusi contoh tetap sama.
 */
export function buildSampleBrokerSummary(referencePrice?: number | null): string {
  if (referencePrice == null || !Number.isFinite(referencePrice) || referencePrice <= 0) return SAMPLE_BBCA_BROKER_SUMMARY;
  const factor = referencePrice / SAMPLE_REFERENCE_PRICE;
  const scale = (raw: string) => {
    const n = parseNumber(raw);
    if (n === null) return raw;
    return formatIdxInt(Math.max(1, roundToTick(n * factor, "IDX", 0)));
  };
  const [header, ...lines] = SAMPLE_BBCA_BROKER_SUMMARY.split("\n");
  const body = lines.map((line) => {
    const [broker, buyVal, buyAvg, sellVal, sellAvg] = line.split("\t");
    return [broker, buyVal, scale(buyAvg), sellVal, scale(sellAvg)].join("\t");
  });
  return [header, ...body].join("\n");
}
