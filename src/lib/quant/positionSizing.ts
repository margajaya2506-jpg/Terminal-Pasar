/**
 * Kalkulator position sizing & lot (pure TypeScript).
 * Ukuran posisi = anggaran risiko ÷ (rugi per unit bila kena SL, termasuk fee beli & jual), dibatasi saldo.
 * IDX dibulatkan ke bawah ke kelipatan 100 lembar (1 lot). Mendukung LONG (SL < Entry) dan SHORT (SL > Entry).
 */
import type { MarketCode } from "@/data/types";
import { roundDownToLot } from "@/lib/backtest/engine";

export const IDX_LOT = 100;
export const DEFAULT_RISK_PCT = 1;

export function defaultFees(market: MarketCode | string): { buyFeePct: number; sellFeePct: number } {
  return market === "IDX" ? { buyFeePct: 0.15, sellFeePct: 0.25 } : { buyFeePct: 0.1, sellFeePct: 0.1 };
}

/** Kelipatan unit: 100 lembar IDX, 1 saham US, 0,0001 crypto, 0,01 lainnya (FX/komoditas/indeks). */
export function unitStep(market: MarketCode | string): number {
  if (market === "IDX") return IDX_LOT;
  if (market === "US") return 1;
  if (market === "CRYPTO") return 0.0001;
  return 0.01;
}

export interface PositionSizingInput {
  capital: number;
  riskPct?: number;
  entry: number;
  stopLoss: number;
  target1: number;
  target2?: number | null;
  market: MarketCode | string;
  buyFeePct?: number;
  sellFeePct?: number;
}

export interface PositionSizingResult {
  side: "LONG" | "SHORT";
  maxRiskBudget: number;
  qty: number;
  /** Lot BEI (qty ÷ 100) untuk IDX; `null` untuk pasar lain. */
  lots: number | null;
  /** Ukuran berdasarkan risiko melebihi saldo, sehingga qty dipotong ke kemampuan saldo. */
  cappedByCapital: boolean;
  /** Nilai beli + fee beli. */
  positionCost: number;
  capitalUsagePct: number;
  /** Rugi bersih bila kena SL (negatif), termasuk fee beli & jual. */
  estNetLossSL: number;
  estNetProfitTP1: number;
  estNetProfitTP2: number | null;
  /** Rugi bersih bila kena SL ÷ modal, % (negatif). */
  actualRiskPct: number;
  warning: string | null;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Net PnL satu posisi `qty` dari entry ke exit (LONG atau SHORT), setelah fee beli & jual. */
export function netPnl(side: "LONG" | "SHORT", qty: number, entry: number, exit: number, buyFeePct: number, sellFeePct: number): number {
  const buyPrice = side === "LONG" ? entry : exit;
  const sellPrice = side === "LONG" ? exit : entry;
  return qty * (sellPrice - buyPrice) - qty * buyPrice * (buyFeePct / 100) - qty * sellPrice * (sellFeePct / 100);
}

export function calculatePositionSize(input: PositionSizingInput): PositionSizingResult {
  const fees = defaultFees(input.market);
  const buyFeePct = input.buyFeePct ?? fees.buyFeePct;
  const sellFeePct = input.sellFeePct ?? fees.sellFeePct;
  const riskPct = input.riskPct ?? DEFAULT_RISK_PCT;
  const { capital, entry, stopLoss, target1, market } = input;
  const target2 = input.target2 ?? null;
  const side: "LONG" | "SHORT" = stopLoss > entry ? "SHORT" : "LONG";
  const maxRiskBudget = r2(Math.max(0, capital) * Math.max(0, riskPct) / 100);
  const empty = (warning: string): PositionSizingResult => ({
    side,
    maxRiskBudget,
    qty: 0,
    lots: market === "IDX" ? 0 : null,
    cappedByCapital: false,
    positionCost: 0,
    capitalUsagePct: 0,
    estNetLossSL: 0,
    estNetProfitTP1: 0,
    estNetProfitTP2: target2 === null ? null : 0,
    actualRiskPct: 0,
    warning,
  });

  if (!(capital > 0)) return empty("Modal harus lebih dari 0.");
  if (!(riskPct > 0)) return empty("Risiko per trade harus lebih dari 0%.");
  if (!(entry > 0) || !(stopLoss > 0) || !(target1 > 0)) return empty("Entry, Stop loss, dan Target 1 harus lebih dari 0.");
  if (stopLoss === entry) return empty("Stop loss sama dengan Entry: jarak risiko 0, ukuran posisi tidak bisa dihitung.");
  if ((side === "LONG" && target1 <= entry) || (side === "SHORT" && target1 >= entry)) {
    return empty(side === "LONG" ? "Stop loss di bawah Entry (LONG) tapi Target 1 tidak di atas Entry: arah level berlawanan." : "Stop loss di atas Entry (SHORT) tapi Target 1 tidak di bawah Entry: arah level berlawanan.");
  }

  // Rugi per unit bila kena SL, termasuk fee kedua sisi.
  const lossPerUnit = -netPnl(side, 1, entry, stopLoss, buyFeePct, sellFeePct);
  // Modal per unit (margin penuh, tanpa leverage): harga entry + fee sisi pembukaan.
  const costPerUnit = entry * (1 + (side === "LONG" ? buyFeePct : sellFeePct) / 100);
  const step = unitStep(market);
  const byRisk = maxRiskBudget / lossPerUnit;
  const byCapital = capital / costPerUnit;
  const cappedByCapital = byRisk > byCapital;
  const qty = roundDownToLot(Math.min(byRisk, byCapital), step);

  if (qty <= 0) {
    if (market === "IDX") {
      const lotCost = IDX_LOT * costPerUnit;
      return empty(
        lotCost > capital
          ? `Saldo tidak cukup untuk 1 lot BEI (butuh ±${Math.ceil(lotCost).toLocaleString("id-ID")}).`
          : `Anggaran risiko ${riskPct}% terlalu kecil untuk 1 lot dengan jarak SL ini. Perlebar risiko atau dekatkan SL.`,
      );
    }
    return empty("Anggaran risiko terlalu kecil untuk 1 unit dengan jarak SL ini.");
  }

  const positionCost = r2(qty * costPerUnit);
  const estNetLossSL = r2(netPnl(side, qty, entry, stopLoss, buyFeePct, sellFeePct));
  return {
    side,
    maxRiskBudget,
    qty,
    lots: market === "IDX" ? qty / IDX_LOT : null,
    cappedByCapital,
    positionCost,
    capitalUsagePct: r2((positionCost / capital) * 100),
    estNetLossSL,
    estNetProfitTP1: r2(netPnl(side, qty, entry, target1, buyFeePct, sellFeePct)),
    estNetProfitTP2: target2 === null ? null : r2(netPnl(side, qty, entry, target2, buyFeePct, sellFeePct)),
    actualRiskPct: r2((estNetLossSL / capital) * 100),
    warning: cappedByCapital ? "Ukuran berdasarkan risiko melebihi saldo: posisi dibatasi ke saldo yang tersedia." : null,
  };
}
