import { describe, expect, it, vi } from "vitest";
import {
  AI_DISCLAIMER,
  DEFAULT_MODELS,
  LOCAL_MODE_LABEL,
  SAMPLE_FINANCIAL_TEXT,
  analyze,
  buildDeterministicReport,
  buildPrompt,
  computeFinancialRatios,
  numbersInLine,
  parseAnalyzeBody,
  parseFinancialStatement,
  parseLlmJson,
  parseLocaleNumber,
  sanitizeContext,
  selectProvider,
  type AnalystContext,
} from "../analyst";

const ctx: AnalystContext = {
  symbol: "BBCA",
  market: "IDX",
  name: "Bank Central Asia Tbk",
  currency: "IDR",
  price: 9_850,
  changePct: 1.03,
  quant: { score: 78, grade: "A", bias: "LONG", pattern: "VCP", mlWinProb: 0.62, baseRate: 0.5, riskReward: 2.1 },
  moneyFlow: { status: "AKUMULASI", score: 72, cmf20: 0.12 },
  decision: { status: "LAYAK", summary: "Semua gate terpenuhi", failed: [] },
  combo: { score: 4, label: "COMBO 4/4" },
  fundamentals: { per: 22, pbv: 4.5, roePct: 21, derPct: null, netMarginPct: 45 },
  health: { label: "MAHAL", flags: ["PBV 4.50× tinggi"] },
  dividends: { dividendYieldPct: 3.2, ttmDividend: 315, frequencyPerYear: 2, lastExDate: 1_766_000_000 },
  headlines: [
    { title: "BBCA laba naik", sentiment: "POSITIF" },
    { title: "BBCA dividen jumbo", sentiment: "POSITIF" },
    { title: "Saham BBCA menguat", sentiment: "POSITIF" },
    { title: "Asing net sell BBCA", sentiment: "NEGATIF" },
  ],
  levels: { entry: 9_850, stopLoss: 9_550, target1: 10_475, target2: 10_850, source: "Auto Setup 1D" },
  marketRegime: "NORMAL",
};

describe("mode deterministik (tanpa API key)", () => {
  it("laporan aset: ringkasan, kekuatan, risiko, level, disclaimer, label mode lokal", () => {
    const r = buildDeterministicReport({ mode: "asset", context: ctx }, Date.UTC(2026, 11, 22));
    expect(r.provider).toBe("local");
    expect(r.label).toBe(LOCAL_MODE_LABEL);
    expect(r.disclaimer).toBe(AI_DISCLAIMER);
    expect(r.summary).toContain("BBCA (Bank Central Asia Tbk) di 9.850 IDR");
    expect(r.summary).toContain("Status keputusan LAYAK");
    expect(r.summary).toContain("3 positif, 1 negatif dari 4 judul");
    expect(r.strengths.join(" ")).toMatch(/Skor quant tinggi/);
    expect(r.strengths.join(" ")).toMatch(/akumulasi/);
    expect(r.strengths.join(" ")).toMatch(/4 dari 4 pilar Combo/);
    expect(r.strengths.join(" ")).toMatch(/Yield dividen TTM 3,20%/);
    expect(r.risks.join(" ")).toMatch(/Valuasi relatif tinggi/);
    expect(r.levels).toMatchObject({ entry: 9_850, stopLoss: 9_550, target1: 10_475, target2: 10_850, riskPct: 3.05, rr1: 2.08 });
    expect(r.levels!.note).toContain("Auto Setup 1D");
  });

  it("risiko: HINDARI, distribusi, SHORT di BEI, regime, data fundamental kosong", () => {
    const r = buildDeterministicReport({
      mode: "asset",
      context: { symbol: "XYZA", market: "IDX", quant: { score: 30, bias: "SHORT" }, decision: { status: "HINDARI", summary: "SL terlalu lebar", failed: ["Risiko: 12% > 8%"] }, moneyFlow: { status: "DISTRIBUSI" }, combo: { score: 0, label: "LEMAH" }, marketRegime: "BEARISH", levels: { entry: 100, stopLoss: 88, target1: 110 } },
    });
    const risks = r.risks.join(" | ");
    expect(risks).toMatch(/Status HINDARI: SL terlalu lebar/);
    expect(risks).toMatch(/Risiko: 12% > 8%/);
    expect(risks).toMatch(/distribusi/);
    expect(risks).toMatch(/long-only/);
    expect(risks).toMatch(/BEARISH/);
    expect(risks).toMatch(/Data fundamental belum tersedia/);
    expect(r.strengths).toEqual(["Belum ada sinyal kuat yang menonjol dari data yang tersedia."]);
  });
});

describe("pembaca laporan keuangan", () => {
  it("angka gaya Indonesia & Inggris", () => {
    expect(parseLocaleNumber("1.234.567")).toBe(1_234_567);
    expect(parseLocaleNumber("1.234,5")).toBe(1234.5);
    expect(parseLocaleNumber("1,234.5")).toBe(1234.5);
    expect(parseLocaleNumber("12,5")).toBe(12.5);
    expect(parseLocaleNumber("(8.210)")).toBe(-8210);
    expect(parseLocaleNumber("-3,25")).toBe(-3.25);
    expect(parseLocaleNumber("1.5")).toBe(1.5);
    expect(parseLocaleNumber("abc")).toBeNull();
  });
  it("satuan, tahun, dan persen", () => {
    expect(numbersInLine("Pendapatan 12,5 T (2024: 10.980 M)")).toEqual([12.5e12, 10_980e9]);
    expect(numbersInLine("Laba 1.620 juta naik 16%")).toEqual([1_620e6]);
    expect(numbersInLine("Revenue 2025 2024 120 100", 1e9)).toEqual([120e9, 100e9]);
  });
  it("contoh: pos utama, unit global, pembanding, rasio", () => {
    const f = parseFinancialStatement(SAMPLE_FINANCIAL_TEXT);
    expect(f).toMatchObject({ revenue: 12_450e9, revenuePrev: 10_980e9, netIncome: 1_620e9, netIncomePrev: 1_395e9, equity: 13_400e9, totalLiabilities: 11_900e9, totalAssets: 25_300e9, operatingCashFlow: 2_050e9, liabilitiesDerived: false });
    const r = computeFinancialRatios(f);
    expect(r).toEqual({ netMarginPct: 13.01, roePct: 12.09, derX: 0.89, debtToAssetsPct: 47.04, revenueGrowthPct: 13.39, netIncomeGrowthPct: 16.13, cashConversion: 1.27 });
  });
  it("rugi bersih bertanda negatif; liabilitas diturunkan dari aset − ekuitas; periode", () => {
    const f = parseFinancialStatement("Laporan Q3 2025\nNet sales 1,200 1,000\nRugi bersih 50 20\nTotal assets 900\nTotal equity 400");
    expect(f.netIncome).toBe(-50);
    expect(f.netIncomePrev).toBe(-20);
    expect(f.totalLiabilities).toBe(500);
    expect(f.liabilitiesDerived).toBe(true);
    expect(f.period).toBe("Q3");
    const r = computeFinancialRatios(f);
    expect(r.netMarginPct).toBe(-4.17);
    expect(r.derX).toBe(1.25);
    expect(r.netIncomeGrowthPct).toBeNull(); // pembanding negatif
  });
  it("Total liabilitas dan ekuitas dibaca sebagai total aset", () => {
    const f = parseFinancialStatement("Jumlah liabilitas dan ekuitas 2.000\nJumlah liabilitas 1.200\nJumlah ekuitas 800");
    expect(f).toMatchObject({ totalAssets: 2_000, totalLiabilities: 1_200, equity: 800 });
  });
  it("laporan deterministik dari teks; teks tanpa angka → panduan", () => {
    const r = buildDeterministicReport({ mode: "financials", text: SAMPLE_FINANCIAL_TEXT, symbol: "CTOH" });
    expect(r.title).toBe("Pembaca laporan keuangan CTOH");
    expect(r.summary).toMatch(/Pendapatan \+13,4%/);
    expect(r.strengths.join(" ")).toMatch(/Laba bersih tumbuh \+16,1%/);
    expect(r.strengths.join(" ")).toMatch(/DER 0,89×/);
    expect(r.ratios?.roePct).toBe(12.09);
    const empty = buildDeterministicReport({ mode: "financials", text: "halo dunia" });
    expect(empty.summary).toMatch(/Belum ada angka yang dikenali/);
  });
});

describe("prompt & provider", () => {
  it("pemilihan provider: Gemini → OpenAI → Anthropic → lokal", () => {
    expect(selectProvider({})).toBeNull();
    expect(selectProvider({ ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: " " })).toBe("anthropic");
    expect(selectProvider({ ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o" })).toBe("openai");
    expect(selectProvider({ ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g" })).toBe("gemini");
  });
  it("buildPrompt: data terstruktur, instruksi JSON, judul berita sebagai kutipan", () => {
    const p = buildPrompt({ mode: "asset", context: ctx });
    expect(p.system).toMatch(/HANYA JSON valid/);
    expect(p.system).toMatch(/bukan instruksi/);
    expect(p.user.startsWith("DATA:\n")).toBe(true);
    const data = JSON.parse(p.user.slice(6, p.user.lastIndexOf("}") + 1));
    expect(data.konteks.symbol).toBe("BBCA");
    expect(data.ringkasanKuantitatif.levels.entry).toBe(9_850);
    const fin = buildPrompt({ mode: "financials", text: SAMPLE_FINANCIAL_TEXT });
    expect(fin.user).toContain('"netMarginPct": 13.01');
  });
  it("parseLlmJson: JSON polos / dibungkus ``` / rusak", () => {
    expect(parseLlmJson('```json\n{"summary":"Oke","strengths":["a",""],"risks":["b"],"levelsNote":"n"}\n```')).toEqual({ summary: "Oke", strengths: ["a"], risks: ["b"], levelsNote: "n" });
    expect(parseLlmJson("maaf")).toBeNull();
    expect(parseLlmJson('{"strengths":[]}')).toBeNull();
  });

  const llmReply = JSON.stringify({ summary: "Narasi LLM", strengths: ["Kuat"], risks: ["Risiko"], levelsNote: "Catatan level" });

  it("tanpa API key → mode lokal tanpa memanggil jaringan", async () => {
    const fetchImpl = vi.fn();
    const r = await analyze({ mode: "asset", context: ctx }, { env: {}, fetchImpl });
    expect(r.provider).toBe("local");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("Gemini: endpoint, header key, JSON mode; hasil memakai narasi LLM + level deterministik", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: llmReply }] } }] })));
    const r = await analyze({ mode: "asset", context: ctx }, { env: { GEMINI_API_KEY: "g-key" }, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODELS.gemini}:generateContent`);
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("g-key");
    expect(DEFAULT_MODELS.gemini).toBe("gemini-3.5-flash-lite");
    const gen = JSON.parse(init!.body as string).generationConfig;
    expect(gen).toEqual({ responseMimeType: "application/json", maxOutputTokens: 4096 }); // tanpa temperature
    expect(r).toMatchObject({ provider: "gemini", model: DEFAULT_MODELS.gemini, summary: "Narasi LLM", strengths: ["Kuat"], risks: ["Risiko"] });
    expect(r.levels).toMatchObject({ entry: 9_850, note: "Catatan level" });
    expect(r.disclaimer).toBe(AI_DISCLAIMER);
  });

  it("OpenAI: base URL kustom, bearer, response_format json", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: llmReply } }] })));
    const r = await analyze({ mode: "financials", text: SAMPLE_FINANCIAL_TEXT }, { env: { OPENAI_API_KEY: "sk-x", OPENAI_BASE_URL: "https://proxy.example.com/v1/", OPENAI_MODEL: "my-model" }, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://proxy.example.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-x");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "my-model", response_format: { type: "json_object" } });
    expect(r).toMatchObject({ provider: "openai", model: "my-model", summary: "Narasi LLM" });
    expect(r.ratios?.netMarginPct).toBe(13.01);
  });

  it("Anthropic: Messages API, header versi, fallback default; refusal → mode lokal", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ model: DEFAULT_MODELS.anthropic, stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: llmReply }] })));
    const r = await analyze({ mode: "asset", context: ctx }, { env: { ANTHROPIC_API_KEY: "ak" }, fetchImpl: ok });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    const h = init.headers as Record<string, string>;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(h["x-api-key"]).toBe("ak");
    expect(h["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", max_tokens: 16000 });
    expect(body.messages[0].role).toBe("user");
    expect(r).toMatchObject({ provider: "anthropic", summary: "Narasi LLM" });

    const refused = vi.fn(async () => new Response(JSON.stringify({ stop_reason: "refusal", content: [] })));
    const r2 = await analyze({ mode: "asset", context: ctx }, { env: { ANTHROPIC_API_KEY: "ak" }, fetchImpl: refused });
    expect(r2.provider).toBe("local");
    expect(r2.note).toMatch(/anthropic gagal/);
  });

  it("HTTP error / balasan tak terbaca → mode lokal dengan catatan", async () => {
    const err = await analyze({ mode: "asset", context: ctx }, { env: { OPENAI_API_KEY: "x" }, fetchImpl: async () => new Response("no", { status: 429 }) });
    expect(err).toMatchObject({ provider: "local", label: LOCAL_MODE_LABEL });
    expect(err.note).toMatch(/HTTP 429/);
    const junk = await analyze({ mode: "asset", context: ctx }, { env: { GEMINI_API_KEY: "g" }, fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "bukan json" }] } }] })) });
    expect(junk.provider).toBe("local");
    expect(junk.note).toMatch(/tidak terbaca/);
  });
});

describe("validasi body", () => {
  it("sanitizeContext: whitelist, potong teks, angka valid saja", () => {
    const c = sanitizeContext({ symbol: "bbca", market: "IDX", price: "9850", evil: "x", headlines: Array.from({ length: 20 }, (_, i) => ({ title: `t${i}`.repeat(1), sentiment: "POSITIF" })), combo: { score: 9, label: "X" }, levels: { entry: 1, stopLoss: "a", target1: 2 } })!;
    expect(c.symbol).toBe("BBCA");
    expect(c.price).toBeNull();
    expect("evil" in c).toBe(false);
    expect(c.headlines).toHaveLength(8);
    expect(c.combo?.score).toBe(4);
    expect(c.levels).toBeNull();
    expect(sanitizeContext({ symbol: "<script>" })).toBeNull();
  });
  it("parseAnalyzeBody", () => {
    expect(parseAnalyzeBody(null)).toEqual({ error: "Body JSON tidak valid." });
    expect(parseAnalyzeBody({ mode: "x" })).toHaveProperty("error");
    expect(parseAnalyzeBody({ mode: "financials", text: "  " })).toHaveProperty("error");
    expect(parseAnalyzeBody({ mode: "financials", text: "a".repeat(20_001) })).toHaveProperty("error");
    expect(parseAnalyzeBody({ mode: "financials", text: "Laba 1", symbol: "bbca" })).toEqual({ mode: "financials", text: "Laba 1", symbol: "BBCA" });
    expect(parseAnalyzeBody({ mode: "asset", context: { symbol: "BBRI" } })).toMatchObject({ mode: "asset", context: { symbol: "BBRI" } });
  });
});
