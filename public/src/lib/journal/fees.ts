/** Fee default jurnal: IDX beli 0,15% / jual 0,25%; lainnya 0,10% / 0,10%. */
export function feeRates(market: string): { buyFeePct: number; sellFeePct: number } {
  return market === "IDX" ? { buyFeePct: 0.15, sellFeePct: 0.25 } : { buyFeePct: 0.1, sellFeePct: 0.1 };
}
