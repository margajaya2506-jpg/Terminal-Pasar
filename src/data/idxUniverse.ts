import { SYMPATHY_GROUPS } from "./sympathyGroups";

/**
 * Universe EOD screener: ±100 saham likuid BEI (LQ45, IDX80, dan seluruh anggota grup Sympathy), tanpa duplikat.
 * Kode tanpa sufiks `.JK`; dipetakan ke Yahoo `<KODE>.JK` oleh resolver simbol.
 */
const CORE = [
  // Perbankan & keuangan
  "BBCA", "BBRI", "BMRI", "BBNI", "BRIS", "BBTN", "ARTO", "BNGA", "NISP", "BJBR", "BJTM", "BFIN", "SRTG",
  // Energi, batu bara, migas
  "ADRO", "AADI", "ADMR", "ITMG", "PTBA", "HRUM", "INDY", "BUMI", "PGAS", "AKRA", "MEDC", "ENRG", "ELSA", "RAJA", "PGEO", "ESSA",
  // Mineral & logam
  "ANTM", "INCO", "MBMA", "NCKL", "MDKA", "AMMN", "BRMS", "TINS",
  // Prajogo & petrokimia
  "BREN", "TPIA", "BRPT", "CUAN", "PTRO",
  // Astra & otomotif
  "ASII", "UNTR", "AALI", "AUTO",
  // Konsumer, ritel, farmasi
  "ICBP", "INDF", "AMRT", "MAPI", "MAPA", "ACES", "ERAA", "KLBF", "SIDO", "MYOR", "UNVR", "HMSP", "GGRM", "CPIN", "JPFA", "MIKA", "HEAL", "SILO",
  // Telco, menara, media, digital
  "TLKM", "ISAT", "EXCL", "TOWR", "TBIG", "MTEL", "GOTO", "BUKA", "EMTK", "SCMA", "MNCN", "DCII", "MTDL",
  // Properti, konstruksi, infrastruktur
  "CTRA", "BSDE", "PWON", "SMRA", "PANI", "JSMR", "SMGR", "INTP",
  // Kertas, perkebunan, industri, logistik
  "INKP", "TKIM", "LSIP", "DSNG", "TAPG", "SSMS", "AVIA", "ARNA", "SMDR", "TMAS", "ASSA",
];

export const IDX_UNIVERSE: string[] = [...new Set([...CORE, ...SYMPATHY_GROUPS.flatMap((g) => g.symbols)])];
