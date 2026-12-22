/** Grup kurasi saham BEI untuk Sympathy Screener (konglomerasi / tema sektor). Kode tanpa sufiks `.JK`. */
export interface SympathyGroup {
  id: string;
  name: string;
  symbols: string[];
}

export const SYMPATHY_GROUPS: SympathyGroup[] = [
  { id: "big-banks", name: "Big Banks", symbols: ["BBCA", "BBRI", "BMRI", "BBNI", "BRIS"] },
  { id: "prajogo", name: "Grup Prajogo", symbols: ["BREN", "TPIA", "BRPT", "CUAN", "PTRO"] },
  { id: "astra", name: "Grup Astra", symbols: ["ASII", "UNTR", "AALI", "AUTO"] },
  { id: "salim", name: "Grup Salim / Indofood", symbols: ["ICBP", "INDF", "AMMN", "MEDC"] },
  { id: "coal-energy", name: "Batu Bara & Energi", symbols: ["ADRO", "ITMG", "PTBA", "PGAS", "AKRA"] },
  { id: "nickel", name: "Nikel & Mineral", symbols: ["ANTM", "INCO", "MBMA", "NCKL", "MDKA"] },
  { id: "telco", name: "Telco & Menara", symbols: ["TLKM", "ISAT", "EXCL", "TOWR", "TBIG"] },
  { id: "consumer", name: "Consumer & Retail", symbols: ["AMRT", "MAPI", "KLBF", "MYOR", "UNVR"] },
  { id: "digital", name: "Teknologi & Digital", symbols: ["GOTO", "BUKA", "EMTK", "DCII", "MTDL"] },
  { id: "property", name: "Properti", symbols: ["CTRA", "BSDE", "PWON", "SMRA", "PANI"] },
];
