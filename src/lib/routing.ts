import { APP_CONFIG } from "@/config/app.config";
import {
  CHART_INTERVALS,
  MARKET_SCOPE_IDS,
  type ChartInterval,
  type MarketCode,
  type MarketScopeId,
} from "@/data/mockMarketData";

export type ViewId = "markets" | "superchart";

export interface RouteState {
  view: ViewId;
  scope: MarketScopeId;
  /** Pasar & simbol dari URL (`m`, `s`). `null` jika tidak ada di URL. */
  market: MarketCode | null;
  symbol: string | null;
  interval: ChartInterval;
}

const MARKET_CODES: MarketCode[] = ["IDX", "US", "CRYPTO", "COMMODITIES", "FX", "BONDS", "INDEX"];

export function parseRoute(params: URLSearchParams): RouteState {
  const viewParam = params.get("view");
  const view: ViewId = viewParam === "superchart" ? "superchart" : "markets";

  const scopeParam = (params.get("scope") ?? "ALL").toUpperCase() as MarketScopeId;
  const scope = MARKET_SCOPE_IDS.includes(scopeParam) ? scopeParam : "ALL";

  const mParam = params.get("m")?.toUpperCase() as MarketCode | undefined;
  const market = mParam && MARKET_CODES.includes(mParam) ? mParam : null;
  const symbol = params.get("s")?.toUpperCase() || null;

  const ivParam = params.get("iv") as ChartInterval | null;
  const interval =
    ivParam && CHART_INTERVALS.includes(ivParam)
      ? ivParam
      : (APP_CONFIG.defaultInterval as ChartInterval);

  return { view, scope, market, symbol, interval };
}

/** URL halaman Markets. `m`/`s` ikut ditulis bila ada simbol terpilih. */
export function marketsHref(scope: MarketScopeId, sel?: { market: MarketCode; symbol: string } | null) {
  const p = new URLSearchParams({ view: "markets", scope });
  if (sel) {
    p.set("m", sel.market);
    p.set("s", sel.symbol);
  }
  return `/?${p.toString()}`;
}

export function superchartHref(market: MarketCode, symbol: string, interval: ChartInterval) {
  const p = new URLSearchParams({ view: "superchart", m: market, s: symbol, iv: interval });
  return `/?${p.toString()}`;
}

export const HOME_HREF = "/?view=markets&scope=ALL";
