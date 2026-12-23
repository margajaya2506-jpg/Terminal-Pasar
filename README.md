# Terminal Pasar

Terminal riset pasar lintas aset: IDX, US Equities, Crypto, Commodities, FX, Macro, dan Gov Bonds.
Nama aplikasi bisa diganti di `src/config/app.config.ts` (`name`, `shortName`).

> Alat riset kuantitatif untuk edukasi, bukan rekomendasi investasi.

## Menjalankan

Butuh Node.js 20.9 atau lebih baru.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | server pengembangan |
| `npm run build` | build produksi (termasuk cek TypeScript) |
| `npm run start` | jalankan hasil build |
| `npm run typecheck` | cek TypeScript saja |
| `npm run lint` | lint tanpa dependensi tambahan: TypeScript strict + larangan variabel tak terpakai, plus aturan teks (`debugger`, `console.log`, `.only(`, `target="_blank"` tanpa `rel`, pola kunci API). Proyek ini tidak memasang ESLint. |
| `npm test` | unit test (Vitest) |

Aplikasi berjalan penuh tanpa variabel lingkungan apa pun: harga memakai Binance/Yahoo bila bisa
dijangkau, sisanya dataset cadangan; login memakai profil lokal.

## Variabel lingkungan (opsional)

Salin `.env.example` ke `.env.local`.

| Variabel | Kegunaan |
| --- | --- |
| `BINANCE_BASE_URL` | Host Binance (default `https://api.binance.com`; pakai `https://data-api.binance.vision` bila wilayah server diblokir). |
| `FRED_API_KEY` | Yield US Treasury 10Y/5Y/1Y harian dari FRED untuk modul Bond Yields. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Kredensial OAuth Google (lihat [Google Sign-In](#google-sign-in-produksi)). |
| `AUTH_SECRET` | Rahasia sesi untuk Auth.js saat Google OAuth diaktifkan. |
| `GEMINI_API_KEY` (+ `GEMINI_MODEL`) | AI Analyst via Google Gemini (prioritas pertama). |
| `OPENAI_API_KEY` (+ `OPENAI_BASE_URL`, `OPENAI_MODEL`) | AI Analyst via OpenAI atau endpoint kompatibel (prioritas kedua). |
| `ANTHROPIC_API_KEY` (+ `ANTHROPIC_MODEL`) | AI Analyst via Claude API (prioritas ketiga; default `claude-opus-5-6`). |
| `TELEGRAM_BOT_TOKEN` | Token bot dari @BotFather untuk webhook dan laporan pagi. |
| `TELEGRAM_CHAT_ID` | Chat/grup tujuan laporan pagi (skrip & GitHub Actions). |
| `TELEGRAM_WEBHOOK_SECRET` | Dicocokkan dengan header `x-telegram-bot-api-secret-token` (sangat disarankan). |

Semua variabel di atas opsional. Tanpa API key AI, AI Analyst tetap jalan dalam Mode Analis Kuantitatif Lokal; tanpa
token Telegram, webhook membalas JSON status dan skrip laporan pagi keluar dengan kode 0.

## Fitur per fase

- **Fase 1 · Shell & design system:** header (Ctrl+K, navigasi, indikator LIVE, tema), routing lewat URL query,
  sidebar watchlist + panel detail aset, Dark/Light Mode.
- **Fase 2 · Data layer:** proxy API live Binance + Yahoo Finance dengan TTL cache, dedupe, fallback per simbol,
  dan polling 25 detik.
- **Fase 3 · Markets:** TradingView Lightweight Charts v5, benchmark interaktif, breadth & pulse, Top Quant Setups,
  movers 6 tab, filter sektor + screener, board komoditas, World Biggest Companies.
- **Fase 4 · Supercharts:** OHLC nyata, legend OHLCV, skala Log/Auto/Reset, preset range ↔ interval, Compare 3
  simbol (skala %), modal Indicators + engine TA, drawing tools tersimpan per simbol.
- **Fase 5 · Quant Engine:** skor 4 dimensi, deteksi pola, model triple-barrier dengan fraksi harga BEI,
  20-Bar Probability Cone, backtest horizon, Auto Setup & Cone nyata di Supercharts.
- **Fase 6 · Macro & final:** Global Government Bond Yields (overlay 12 negara), Global Economy per benua,
  peta inflasi dunia offline, Earnings & IPO Calendar, Economic Calendar + Consensus Accuracy, Terminal Footer,
  dan auth profil lokal (siap Google OAuth). Tidak ada lagi seksi placeholder di halaman Markets.
- **Fase 7 · Universal search & backtester:** cari ticker apa pun (IDX, US, crypto, indeks, FX, komoditas) di luar
  registry, buka di Supercharts / simpan ke ★ Fav, dan Strategy Backtester (4 strategi) dengan KPI, equity curve,
  trade log, serta marker BUY/SELL di chart.
- **Fase 8 · Histori, replay & stream:** range default lebih lebar dan histori lama dimuat otomatis saat chart digeser
  ke kiri, Bar Replay + paper trading manual, candle crypto live lewat WebSocket Binance, dan Bandingkan Semua Strategi.
- **Fase 9 · Setup adaptif, sizing & jurnal:** Auto Setup mengikuti timeframe chart (Scalp/Intraday/Swing, TP1/TP2),
  kalkulator Position Sizing & Lot di panel detail aset, dan Trading Journal dengan analytics + Export CSV.
- **Fase 10 · Money flow & keputusan:** proxy aliran uang (CMF20, OBV, VSA, turnover), status keputusan
  LAYAK / TUNGGU / HINDARI dengan deteksi ARA/ARB BEI, Mode Pasar IHSG, dan Kalkulator Bandar (broker summary manual).
- **Fase 11 · Combo, sympathy & EOD scan:** Sinyal Combo 4-Way (aliran uang, volume, teknikal, relative strength),
  Sympathy Screener 10 grup saham IDX, universe 96 saham, skrip `npm run scan:eod` + workflow GitHub Actions harian,
  dan filter Keputusan / Aliran Uang / Combo di screener.
- **Fase 12 · Fundamental, dividen & berita:** dividen 5 tahun, yield TTM, split, rata-rata penurunan ex-date, snapshot
  PER/PBV/ROE/DER dengan label MENARIK/WAJAR/MAHAL, dan Radar Berita RSS dengan skor sentimen ID/EN.
- **Fase 13 · AI Analyst & Bot Telegram:** ringkasan riset per emiten dan pembaca laporan keuangan (LLM opsional, mode
  lokal deterministik tanpa key), webhook bot Telegram `/cek`, `/top10`, `/pasar`, dan laporan pagi terjadwal.

## Arsitektur

```
src/
  app/                    App Router: page, layout, globals.css, route handler API
  app/api/market/         quotes, ohlc, quant, macro (proxy & agregasi di server)
  app/api/auth/config  status provider login
  components/
    shell/ header/        kerangka aplikasi, header, nav, tema, live indicator
    markets/              MarketsView, registry seksi, TerminalFooter
    markets/sections/     satu komponen per jenis seksi (lihat tabel scope di bawah)
    macro/                UI bersama modul macro + overlay yield
    superchart/           ChartCanvas, toolbar, legend, footer, drawing overlay
    sidebar/ modals/ ui/  watchlist & detail aset, palette/compare/indicators/sign-in, primitif UI
  config/app.config.ts    nama, simbol default, zona waktu, kunci localStorage
  data/                   tipe, registry aset, data cadangan pasar & macro, geometri peta
  hooks/                  useMarketData, useOhlc, useQuant, useMacro, polling, routing, shortcut
  lib/market/             provider, TTL cache, service quote/OHLC/quant/macro
  lib/ta/ lib/quant/      indikator teknikal & Quant Engine (TypeScript murni)
  lib/macro/              bonds, calendar (KPI), skala inflasi, adapter World Bank & FRED
  lib/auth/ lib/drawing/  profil lokal, geometri & riwayat drawing
  store/                  Zustand: terminal, market, chart, drawing, auth
scripts/build-world-map.py  generator geometri peta dari world-atlas (Natural Earth)
```

Prinsip: semua I/O ke penyedia data terjadi di route handler server (tanpa CORS, dengan cache);
perhitungan (TA, quant, KPI kalender, filter bond) ada di modul murni yang diuji Vitest; client hanya
membaca endpoint lewat hook dengan cache kecil.

## Routing (URL query, tanpa reload)

| URL | Tampilan |
| --- | --- |
| `/?view=markets&scope=ALL` | Markets, semua pasar (default) |
| `/?view=markets&scope=IDX` | Scope: `IDX`, `US`, `CRYPTO`, `COMMODITIES`, `FX`, `MACRO`, `BONDS` |
| `/?view=superchart&m=IDX&s=BBCA&iv=1D` | Superchart. `iv`: `1m 5m 15m 30m 1H 4H 1D 1W` |

Saat simbol dipilih di Markets, `m` dan `s` ikut ditulis ke URL supaya link bisa dibagikan.

### Seksi per scope

| Scope | Seksi |
| --- | --- |
| ALL | Benchmarks, Breadth & Pulse, Top Quant Setups, Commodities, movers IDX/US/Crypto, World Biggest Companies, Bond Yields, Global Economy, Inflation Map, Earnings & IPO, Economic Calendar |
| IDX / US | Breadth, Earnings & IPO (pasar sendiri), filter sektor, screener (+ World Biggest di US) |
| CRYPTO | Breadth, Crypto Movers, kategori, screener |
| COMMODITIES / FX | Board, movers, screener |
| MACRO | Benchmarks, World Indices, Economic Calendar, Inflation Map, Global Economy, Bond Yields |
| BONDS | Bond Yields overlay, Bond Quotes |

## Shortcut

- `Ctrl+K` / `⌘K`: Command Palette (ketik ≥ 2 huruf untuk mencari semua ticker; Enter membuka di Supercharts) · `]`: buka/tutup sidebar watchlist
- Drawing: `Esc` kembali ke Crosshair · `Delete` hapus terpilih · `Ctrl+Z` undo · `Ctrl+Y` / `Ctrl+Shift+Z` redo

## Endpoint API

| Endpoint | Cache server | Isi |
| --- | --- | --- |
| `GET /api/market/quotes?scope=ALL&extra=US:PLTR` | 25 dtk/simbol | Quote live + fallback per simbol (+ maks. 30 ticker dinamis) |
| `GET /api/market/search?q=pltr&category=ALL` | 5 mnt (gagal provider 30 dtk) | Pencarian registry + Yahoo + Binance |
| `GET /api/market/ohlc?m=IDX&s=BBCA&iv=1D&range=6M` | 45 dtk (fallback 15 dtk) | Bar OHLCV |
| `GET /api/market/ohlc?m=CRYPTO&s=BTCUSDT&iv=1m&range=5D&endTime=…` | 10 mnt (gagal 15 dtk) | Batch histori lama Binance |
| `GET /api/market/quant?m=IDX&s=BBCA` | 5 mnt | Quant Engine dari OHLC harian 1Y |
| `GET /api/market/macro` | 15 mnt (cadangan 2 mnt) | Bond yields, ekonomi global, earnings, IPO, kalender ekonomi |
| `GET /api/market/fundamentals?market=IDX&symbol=BBCA` | 6 jam (gagal total tidak di-cache) | Dividen, split, PER/PBV/ROE/DER, label valuasi |
| `GET /api/market/news?scope=IDX&symbol=BBCA` | 10 mnt | Berita RSS + sentimen + tag ticker |
| `POST /api/ai/analyze` | — | AI Analyst (`mode: "asset"` atau `"financials"`) |
| `POST /api/telegram/webhook` | — | Webhook bot Telegram (`GET` = status konfigurasi) |
| `GET /api/auth/config` | — | `{ local: true, google: boolean }` |

### `/api/market/quotes`

Crypto dari Binance `/api/v3/ticker/24hr` (satu request); lainnya Yahoo Finance chart (maks. 6 paralel, timeout
batch 12 detik). Provider yang gagal total diistirahatkan 15 detik; simbol yang gagal memakai `FALLBACK_QUOTES`.
Respons `{ status: "live" | "partial" | "mock", updatedAt, scope, sources, fallbackKeys, quotes }`. Enam aset tanpa
sumber publik gratis (`COAL`, `CPO`, `NICKEL`, `ID10Y`, `JP10Y`, `DE10Y`) selalu memakai fallback.

Parameter `extra` berisi key ticker dinamis (favorit atau simbol aktif di luar registry). Ticker dinamis tidak
pernah diberi harga karangan: bila provider gagal, quote-nya tidak ada dan UI menampilkan "—".

### `/api/market/search`

`category`: `ALL | IDX | US | CRYPTO | MACRO` (MACRO = indeks, FX, obligasi, komoditas); kategori lain → 400.
Urutan sumber: registry lokal dulu, lalu Yahoo autocomplete (`v1/finance/search`, timeout 5 detik; untuk kategori IDX
ditambah query `<q>.JK`) dan daftar pair Binance (`exchangeInfo?permissions=SPOT`, hanya TRADING + quote USDT, cache 6 jam).
Hasil di-dedupe per `MARKET:SYMBOL` (registry menang), difilter kategori, maks. 25. Pemetaan Yahoo: `.JK` → IDX,
`^…`/INDEX → INDEX, `=X`/CURRENCY → FX, `=F`/FUTURE → COMMODITIES, EQUITY/ETF di bursa AS → US, sisanya dibuang.
Provider gagal tidak pernah membuat 500: respons tetap berisi hasil registry, dengan `providers.yahoo/binance = "error"`.

Respons `{ query, category, results: [AssetMeta + { key, source: "registry" | "yahoo" | "binance" }], providers, updatedAt }`.

### Ticker dinamis (`src/lib/market/symbols.ts`)

`resolveAssetMeta(market, symbol)` mencari di registry dulu, lalu membuat metadata dinamis dengan validasi regex:
IDX 4 huruf → `XXXX.JK`, 0 desimal, IDR; US `PLTR`/`BRK-B` → Yahoo, 2 desimal, USD; crypto → Binance dengan
normalisasi USDT (`PEPE` → `PEPEUSDT`) dan desimal adaptif dari harga; indeks `^FTSE`, FX `EURUSD` (→ `EURUSD=X`),
komoditas `GC=F` → Yahoo langsung. Format lain → 404. Endpoint ohlc/quant memakai resolver yang sama; ticker dinamis
tanpa data provider mendapat `status: "unavailable"` (badge NO DATA) dan quant butuh ≥ 30 bar harian.
Metadata ticker dinamis yang dibuka atau difavoritkan disimpan di `useTerminalStore.dynamicAssets` (localStorage,
maks. 60, favorit & simbol aktif tidak pernah dibuang) dan muncul di grup watchlist **★ SIMBOL TAMBAHAN**.

### `/api/market/ohlc`

`range`: `1D 5D 1M 3M 6M YTD 1Y 5Y ALL`. Crypto → Binance klines; lainnya → Yahoo (4H = 60m diagregasi,
range intraday dipersempit, lihat `effectiveRange`). Gagal → OHLC cadangan deterministik yang berakhir di harga terakhir.

Supercharts memetakan range ke interval otomatis (1D→5m, 5D→15m, 1M→1H, 3M–1Y→1D, 5Y/All→1W). Range default per
interval: 1m→5D, 5m/15m/30m→1M, 1H→6M, 4H→1Y, 1D→1Y, 1W→5Y. Saat interval diganti (dari toolbar maupun URL),
range lama dipertahankan bila hasilnya 20–10.000 bar, selain itu memakai default (`src/lib/superchart/rangeInterval.ts`).
Batas Yahoo per interval: 1m maks 5D, 5m/15m/30m maks 1M, 1H/4H maks 1Y, 1D/1W sampai All.

`endTime` (Unix detik, opsional, khusus Binance) mengambil 1.000 candle dengan open time ≤ `endTime` lewat
`/api/v3/klines?endTime=<ms>`. Respons menyertakan `endTime` dan `hasMoreHistory` (`false` bila batch tidak penuh =
awal histori). Batch histori lama tidak pernah memakai data cadangan: provider gagal atau bukan Binance → `bars: []`.

### Histori lama (auto-load ke kiri)

Chart memantau `timeScale().subscribeVisibleLogicalRangeChange`. Saat `from < 5` (digeser mentok kiri) dan tidak sedang
memuat: crypto Binance memuat batch `endTime = bar pertama − 1` (maks. 4 batch), digabung di depan dengan dedupe timestamp
(`mergeOlderBars`); pasar lain menaikkan range Yahoo satu tingkat (1D → 5D → 1M → 3M → 6M → 1Y → 5Y → All) sampai batas
interval. Posisi scroll/zoom tidak di-reset (fit hanya saat simbol/interval/range pilihan pengguna berubah). Legend
menampilkan "memuat histori lama…" atau info batas, mis. "Batas histori 1m Yahoo" / "Awal histori Binance tercapai".

### Stream candle live crypto (`src/hooks/useBinanceStream.ts`)

Aset `CRYPTO` dengan data live Binance (dan Replay mati) membuka WebSocket browser ke
`wss://data-stream.binance.vision/ws/<symbol>@kline_<interval>`. Tiap pesan memperbarui candle terakhir lewat
`series.update()` (atau menambah candle baru) tanpa `fitContent`; badge **STREAM** tampil saat terhubung. Koneksi ditutup
bersih saat simbol/interval berganti, Replay aktif, atau unmount. Bila diblokir/offline, hook mencoba ulang 3 kali
(2, 5, 15 detik) lalu diam; chart tetap memakai data REST.

### `/api/market/quant`

Semua perhitungan di `src/lib/quant/`:

- `scoring.ts`: Trend 35%, Momentum 30%, Squeeze 15%, Liquidity 20%. Grade A+ ≥ 90, A ≥ 84, A- ≥ 78, B+ ≥ 72,
  B ≥ 65, B- ≥ 58, C+ ≥ 50, selain itu C. Bias LONG bila rata-rata Trend & Momentum ≥ 50. Minimal 30 bar.
- `patterns.ts`: High Tight Flag, VCP Breakout, 52W High Breakout, Cup & Handle, Pullback EMA 20, Mean Reversion,
  lalu Trend Continuation / Consolidation.
- `tripleBarrier.ts`: TP +2.5×ATR14, SL −1.25×ATR14 (dibulatkan ke fraksi BEI di `ticks.ts`), barrier vertikal 20 bar,
  base rate dari seluruh histori (TP & SL di bar yang sama = kalah), `mlWinProb` 0.20–0.82, Expected R = p × RR − (1 − p),
  backtest 1W/1M/3M/6M = 5/21/63/126 bar.
- `cone.ts`: log-normal dari ≤ 120 return, drift diredam 50% dan dibatasi ±30%/tahun, P95/P84/P50/P16/P05.

Respons `{ key, status, source: "engine" | "fallback", updatedAt, historyBars, profile, cone, cone20Pct, microstructure, atr, diagnostics }`.
Panel detail aset dan Supercharts memakai endpoint ini; daftar (screener, setup cards, tab Q4, movers) masih profil contoh.

### Strategy Backtester (`src/lib/backtest/`, client-side)

Tombol **Backtest** di toolbar Supercharts membuka panel di bawah chart. Backtest berjalan di browser atas bar yang
sedang tampil di chart (minimal 60 bar), long-only, satu posisi sekaligus.

- **Strategi:** EMA Cross 9/21; RSI Reversion (masuk saat RSI14 naik melewati 30, keluar saat RSI > 65);
  Breakout 20 (Donchian 20 masuk / 10 keluar); Triple Barrier (TP +2,5×ATR, SL −1,25×ATR, batas waktu 20 bar,
  masuk saat close > EMA20 > SMA50, RSI > 50, histogram MACD > 0); **IDX Pullback & Akumulasi** (v1.1, warmup 50 bar:
  tren sehat close > SMA50 atau EMA20 ≥ 98,5% SMA50, RSI14 sempat < 45 di 3 bar sebelumnya lalu memantul dengan close naik,
  CMF20 > 0 kecuali volume nol; SL −1,75×ATR, TP +3×ATR, keluar saat RSI > 72 atau setelah 25 bar); **Cycle DSS Bressert**
  (v1.2, warmup 50 bar: DSS 13/8/3 memotong ke atas signal setelah < 30 dalam 4 bar terakhir, close naik, dan close > 92%
  SMA50 atau EMA21 ≥ 95% SMA50; keluar saat DSS memotong ke bawah signal dari > 75, SL −2×ATR, TP +4×ATR, atau setelah 55 bar).
- **Tanpa look-ahead:** sinyal di close bar i, eksekusi di open bar i+1. Gap melewati SL/TP keluar di open.
  SL dan TP tersentuh di candle yang sama → dihitung SL. Posisi terbuka ditutup di close terakhir (alasan END).
- **Default:** modal IDX Rp100.000.000, US/crypto 10.000; mode Risk 2% per trade (atau alokasi % ekuitas);
  biaya IDX beli 0,15% / jual 0,25%, lainnya 0,10% / 0,10%; SL/TP % opsional. Mode Risk memasang stop proteksi
  2×ATR bila SL kosong. Lot IDX 100 lembar (dibulatkan ke bawah), US 1 lembar, crypto 0,0001.
- **KPI:** Win/Loss, Win Rate, Profit Factor (∞ bila tanpa loss), Net Profit nominal & %, Max Drawdown, Expectancy;
  tab Equity Curve dan Trade Log; tombol Toggle Markers menampilkan marker BUY/SELL lewat `createSeriesMarkers`.

### Bar Replay + paper trading (`src/lib/replay/engine.ts`, `ReplayPanel.tsx`)

Tombol **Replay** di toolbar (menutup drawer Backtest; membuka Backtest menutup Replay). Chart hanya menampilkan
`bars[0..replayIndex]`, mulai di 50% jumlah bar (bisa digeser lewat slider titik mulai sebelum trading dimulai).
Kontrol: Reset, Play/Pause (1x = 700 ms, 2x = 350 ms, 5x = 140 ms per candle), Next +1 bar, Exit Replay. Order virtual:
alokasi 25/50/100% kas, SL % dan TP % opsional, BUY (tanpa posisi) / SELL (posisi terbuka) di close bar yang sedang tampil.
Saat maju satu candle, SL/TP dicek intrabar dengan aturan yang sama seperti backtester (gap → open; SL & TP di candle yang
sama → SL). Fee & lot memakai default backtester (IDX 0,15%/0,25%, lot 100; lainnya 0,1%/0,1%), trade memakai tipe
`BacktestTrade` dan KPI `computeStats`. Ringkasan: Ekuitas, Unrealized PnL, Realized PnL, Win/Loss, Win Rate, plus
riwayat trade; marker BUY/SELL tampil di chart. Selama replay, stream, auto-load histori, dan Auto Setup (level Quant dari
data terbaru) dimatikan agar tidak ada look-ahead.

### Auto Setup adaptif (`src/lib/quant/adaptiveSetup.ts`)

Saat **⚡ Auto Setup** aktif, Entry / Stop loss / Target 1 / Target 2 dihitung dari ATR14 bar yang sedang tampil di chart
(ikut timeframe dan Bar Replay, tanpa look-ahead), bukan lagi ATR harian Quant Engine.

| Mode | Interval (Auto) | SL | TP1 | TP2 |
| --- | --- | --- | --- | --- |
| SCALP | 1m, 5m | 1,0×ATR | 1,5×ATR | 2,5×ATR |
| INTRADAY | 15m, 30m, 1H, 4H | 1,25×ATR | 2,0×ATR | 3,25×ATR |
| SWING | 1D, 1W | 1,25×ATR | 2,5×ATR | 4,0×ATR |

Bias: LONG bila EMA9 > EMA21 dan close ≥ EMA21, SHORT bila EMA9 < EMA21 dan close < EMA21 (selain itu EMA9 vs EMA21).
IDX dibulatkan ke fraksi BEI (`ticks.ts`; SL menjauhi entry) dengan jarak minimal 1 tick Entry–SL, Entry–TP1, dan TP1–TP2.
Chart menggambar 4 garis (Entry biru solid, SL merah dashed, TP1 hijau dashed, TP2 hijau dotted); legend menampilkan
mis. `SCALP · LONG · SL −0.4% · TP1 +0.7% · TP2 +1.2%` dan pemilih Auto / Scalp / Intraday / Swing (tersimpan).
Butuh minimal 22 bar. Level aktif juga dipakai kartu level dan Position Sizer di panel detail aset.

**Multi-Timeframe & arah manual.** Pemilih arah **Auto / LONG / SHORT** di legend memaksa arah level (buy on dip / sell on
rally) dengan ATR dan fraksi tick timeframe aktif; Auto = bias lokal. Saat Auto Setup aktif, chart juga mengambil OHLC
timeframe besar (`higherTimeframeFor`: 1m→15m, 5m/15m→1H, 30m→4H, 1H/4H→1D, 1D→1W, 1W→tidak ada) dengan range default
HTF lewat `useOhlc` (cache client 60 detik), lalu membandingkan arah setup dengan `localBias` HTF
(`evaluateMtfAlignment`). Badge hijau **ALIGNED · HTF 1H LONG** bila searah, amber **COUNTER-TREND · HTF 1H LONG** bila
berlawanan (dengan tooltip). Selama Bar Replay hanya candle HTF yang sudah tutup sebelum bar terakhir yang dipakai.
Arah manual tersimpan dan langsung memperbarui garis chart serta Position Sizer.

**Level stabil dari candle tutup.** Saat pasar live, `computeAdaptiveSetup({ useClosedCandle: true })` menghitung ATR14,
bias, dan Entry dari candle terakhir yang sudah tutup (`bars.slice(0, -1)`, bila bar ≥ 23), jadi garis Entry/SL/TP1/TP2
diam selama candle live masih bergerak lewat WebSocket Binance atau polling Yahoo, dan baru pindah saat candle benar-benar
tutup. Candle terakhir yang sudah lewat masa intervalnya + toleransi jam 2 menit (mis. akhir pekan untuk 1D) dianggap
tutup. `AdaptiveSetup.anchorTime` menyimpan waktu candle acuan. Bar Replay memakai `useClosedCandle: false` (bar replay
terakhir). Candle stream yang sudah tutup kini disimpan (`nextStreamState`, maks 500) dan digabung lewat
`applyLiveBars`, sehingga candle yang baru tutup memakai nilai finalnya, bukan snapshot REST yang belum final.

**Kunci Rencana.** Tombol **Kunci** di baris kontrol Auto Setup menyimpan snapshot level ke `useChartStore.lockedSetups`
(kunci `${assetKey}:${interval}`, tersimpan di localStorage, maks 50 terbaru). Saat terkunci tombol menjadi
**Terkunci · Buka** (aksen), garis chart, Position Sizer, kartu Keputusan, dan jurnal memakai level terkunci
(`activeSetup = lockedSetup ?? adaptive`), dan badge status live dari `evaluateSetupProgress` tampil: **AKTIF ±x,x%**,
**KENA TP1**, **KENA TP2**, atau **KENA SL**. Bila SL dan TP tersentuh di candle yang sama, SL dihitung lebih dulu
(konservatif); TP1 yang sudah tersentuh tidak turun kembali ke AKTIF. Status memindai high/low candle yang dimulai setelah
waktu kunci, ditambah harga terakhir. Mengganti gaya (Scalp/Swing/…) atau arah (LONG/SHORT/Auto) membuka kunci otomatis.
Selama Bar Replay (v1.1) tombol Kunci memakai kunci lokal replay yang terpisah dari kunci live: level tidak bergeser saat
**Next +1**, progres dihitung dari semua bar replay setelah candle acuan, dan kunci replay dilepas saat keluar Replay
atau menekan Reset. Tombol **Isi SL/TP** di panel replay menyalin SL% dan TP1% Auto Setup LONG ke form order virtual.

**Kotak posisi & geser level (`SetupOverlay.tsx`).** Auto Setup tampil sebagai kotak bergaya Long/Short Position: dari
candle acuan (`anchorTime`, dijepit ke tepi kiri bila sudah keluar layar) sampai tepi kanan area plot, zona hijau
Entry→TP1 (16%) dan TP1→TP2 (8%, tepi putus-putus), zona merah Entry→SL, garis Entry aksen, serta label
`TP2 · harga (±x% · rR)`, `TP1 · …`, `ENTRY · harga · R:R 1:r` (🔒 bila terkunci), dan `SL · harga (−x%)`. Garis harga
penuh disembunyikan (`lineVisible: false`) tapi label angka di sumbu kanan tetap. Wrapper dan SVG `pointer-events-none`
sehingga pan/zoom chart tetap bebas; hanya 4 hit-area garis (10 px, `cursor-ns-resize`) yang bisa digeser. Selama drag
pan/zoom chart dimatikan sementara, harga dari `coordinateToPrice` diproses `updateSetupLevel` (pembulatan tick/fraksi
BEI, urutan anti-terbalik minimal 1 tick, R:R & persen dihitung ulang), dan kotak + label sumbu bergerak real-time. Saat
dilepas, level disimpan sebagai rencana terkunci sehingga tidak tertimpa tick live, dan Position Sizer serta kartu
Keputusan langsung memakai level baru. Sinkron pan/zoom lewat langganan visible range, ResizeObserver, dan rAF hanya
selama tombol ditekan (tidak ada loop saat diam). Overlay berada di bawah lapisan gambar, dan tidak bisa digeser saat
Bar Replay.

### Efek suara (`src/lib/audio/soundFx.ts`, `useSoundStore.ts`, `SoundControl.tsx`)

Synthesizer Web Audio murni tanpa file audio: 7 efek (`entry` klik + chime 120 ms, `lock` tock-ting, `unlock` nada turun,
`tp1` C5→E5, `tp2` C5→E5→G5, `sl` E4→C4, `alert` ping bel), tiap nada dengan attack 10 ms dan release eksponensial,
diskalakan volume. `playSound(event, { enabled, volume })` aman di SSR/Node (tanpa `window`/`AudioContext` cukup
mengembalikan `false`), memanggil `resume()` bila context `suspended`, dan tidak pernah melempar error. Pengaturan
tersimpan di `useSoundStore` (aktif default, volume 0,35, rentang 0,1–1,0); `triggerSound(event)` membaca store.

Bunyi di Supercharts: Kunci (tombol atau lepas drag level) → `lock`, Buka / buka otomatis karena ganti gaya atau arah →
`unlock`, dan transisi status rencana terkunci ke KENA TP1/TP2/SL → `tp1`/`tp2`/`sl`, hanya saat status berpindah
(`createProgressTracker`; tidak saat halaman dimuat, saat rencana baru dikunci, atau tiap tick). Bar Replay: BUY → `entry`,
posisi tertutup (TP/SL otomatis atau SELL manual) → `tp1` bila TP atau untung, `sl` bila SL atau rugi. Tombol speaker
di ujung kanan toolbar Supercharts membuka popover: Efek Suara On/Off, Volume, dan Uji Suara (Entry, TP1, TP2, SL).
`alert` sudah tersedia di mesin suara tetapi belum dipicu otomatis.

### Position Sizing & Lot (`src/lib/quant/positionSizing.ts`, `PositionSizerCard.tsx`)

Qty = (modal × risiko%) ÷ rugi per unit bila kena SL (termasuk fee beli & jual), dibatasi saldo (`cappedByCapital`).
IDX dibulatkan ke bawah kelipatan 100 lembar (lot), US 1 saham, crypto 0,0001. Fee default IDX 0,15% / 0,25%, lainnya
0,10% / 0,10%. Output: anggaran risiko, qty & lot, biaya posisi (+ fee beli) & % modal, estimasi rugi bersih bila SL,
profit bersih TP1/TP2. Warning untuk SL = Entry, arah level berlawanan, saldo kurang dari 1 lot BEI, atau risiko terlalu
kecil. Kartu di panel detail aset terisi otomatis dari Auto Setup aktif di Supercharts (atau level Quant harian di
Markets), bisa diedit manual; modal & risiko% disimpan terpisah untuk IDR dan USD (`terminal-pasar-sizer`).

### Trading Journal (`src/lib/journal/`, `useJournalStore.ts`, `JournalModal.tsx`)

Tombol **Trading Journal** (ikon buku) di rail kanan membuka 3 tab: Ringkasan & Analytics (KPI, breakdown per gaya, per tag,
simbol teratas, tag terbaik/terburuk), Riwayat Trade (hapus per baris), dan + Catat Trade (otomatis terisi simbol aktif,
bias & gaya dari Auto Setup; fee otomatis bisa diganti; qty IDX wajib kelipatan 100). Tag preset: Sesuai Plan, Breakout,
Pullback, FOMO, Cut Loss Telat, Take Profit Cepat. Data di localStorage (`terminal-pasar-journal`, maks. 2.000 entri).
**Export CSV** (`journalToCsv`): header + satu baris per trade, CRLF, BOM UTF-8, sel teks yang diawali `= + - @`
dinetralkan agar aman dibuka di Excel. Di Bar Replay, **Simpan ke Journal** memasukkan trade replay yang sudah ditutup
(tanpa dobel simpan).

### Aliran uang / smart money proxy (`src/lib/quant/moneyFlow.ts`)

Dari OHLCV harian (bukan data broker): **CMF20** (Σ multiplier × volume ÷ Σ volume, −1…+1), **OBV** + tren 20 bar
(perubahan OBV ≥ ±10% dari total volume 20 bar = UP/DOWN) dan divergensi (bullish: harga ≤ +1% tapi OBV naik; bearish:
harga ≥ +1% tapi OBV turun), **VSA** bar terakhir (volume ≥ 1,5× rata-rata 20 bar + close di ⅓ atas = Stopping Volume;
close di ⅓ bawah atau upper wick ≥ 50% = Buying Climax; volume < 0,65× = No Demand (bar naik) / No Supply (bar turun)),
dan rata-rata nilai transaksi (close × volume) 20 bar. Skor 0–100 (50 + CMF20×80 dibatasi ±25, OBV ±10, divergensi ±10,
VSA −10…+10): ≥ 60 AKUMULASI, ≤ 40 DISTRIBUSI. Disertakan di `QuantRun` dan respons `/api/market/quant` (`moneyFlow`,
`araArb`). UI hanya memakainya dari data live.

### Keputusan setup (`src/lib/quant/decisionGate.ts`)

`evaluateDecision` menghasilkan **LAYAK / TUNGGU / HINDARI** + checklist gate (ok / warn = TUNGGU / block = HINDARI):

| Gate | Lolos | TUNGGU | HINDARI |
| --- | --- | --- | --- |
| Arah LONG-only BEI (IDX) | bias LONG | — | bias otomatis SHORT (downtrend) atau override SHORT |
| Searah HTF | ALIGNED | COUNTER_TREND | — |
| Risiko ke cut loss | ≤ 6% | 6–8% | > 8% |
| R:R ke TP1 | ≥ 1,2× | < 1,2× | — |
| Likuiditas (IDX) | ≥ Rp2 M/hari | data volume belum ada | < Rp2 M/hari |
| ARA/ARB 3 hari (IDX) | tidak ada | ada | — |
| Aliran uang | bukan distribusi | DISTRIBUSI | DISTRIBUSI kuat (skor ≤ 25) |
| Mode pasar IHSG (IDX) | NORMAL / CAUTIOUS | BEARISH / CRASH | — |

ARA/ARB dicek di 3 bar harian terakhir: perubahan ≥ 90% batas ARA (≤ Rp200 35%, ≤ Rp5.000 25%, > Rp5.000 20%) atau
≤ −13,5% (90% dari ARB 15%), atau candle terkunci (high = low) dengan perubahan ≥ 10%. Di Supercharts level berasal dari
Auto Setup aktif; di Markets dari level Quant harian. Mode Auto untuk saham IDX diberi penanda **BEI · LONG-only**. Sejak
v1.1, bias SHORT otomatis di saham IDX tidak digambar sebagai kotak posisi maupun garis SL/TP; HUD menampilkan
**Downtrend · Tunggu Reversal (BEI LONG-only)** dan gate tetap menandainya HINDARI. Pilih SHORT manual bila ingin melihat
level untuk analisis teknikal. Label di dalam kotak dipersingkat (`SL`, `ENTRY`, `TP1`, `TP2`) bila kotak < 210 px,
disembunyikan bila < 110 px, dan selalu dipotong sebelum padding kanan aman agar tidak menimpa badge sumbu harga.

### Cycle Theory: DSS Bressert & Cycle Window (`src/lib/ta/indicators.ts`, `src/lib/quant/cycleTracker.ts`)

Indikator **DSS Bressert (13, 8, 3)** tampil di pane osilator sendiri (garis DSS biru, signal oranye, referensi 80/20) dan
masuk favorit default di modal Indicators (favorit lama ikut ditambah sekali lewat migrasi store v1). Saat DSS aktif di
timeframe 1D atau 1W, legend menampilkan pill **Cycle Window**, mis. `DCL · Bar 44 (Jendela 35–65)` atau
`WCL · Mgg 29 (Jendela 26–34)`, berwarna aksen saat masuk jendela cycle low atau melewatinya, dengan tooltip edukatif.
Cycle low terakhir = swing low terkonfirmasi (5 bar kiri, 3 bar kanan) saat DSS ≤ 30 yang juga terendah dalam setengah
jendela minimum sebelumnya; bila belum ada, dipakai low terdalam dalam 1,5× jendela maksimum yang sudah memantul.
Semua hanya memakai bar s.d. bar terakhir.

### Full Cycle Map v1.3 (`analyzeFullCycleMap`, `CycleOverlay.tsx`)

Tombol **Cycles** di toolbar (di samping Auto Setup, hanya 1D & 1W; di intraday tombolnya nonaktif) menyalakan peta
siklus di main pane, dengan chip layer **DCL**, **WCL**, dan **4YCL**. Overlay `pointer-events-none` dan hanya sebesar
pane harga, jadi sub-pane RSI/MACD/DSS tidak tertutup.

- **DCL & HCL (1D):** semua Daily Cycle Low historis (swing low 5/3 saat DSS ≤ 30, jarak minimum 28 bar), badge biru
  `DCL` dengan durasi siklus (mis. `45d`), Half Cycle Low (low minor 22–38 bar setelah DCL), dan kotak proyeksi DCL
  berikutnya (bar 35–65 sejak DCL terakhir).
- **WCL (1D & 1W):** di 1D bar harian diagregasi ke candle mingguan (Senin–Minggu) tanpa fetch tambahan, lalu DSS
  mingguan dipakai untuk menandai Weekly Cycle Low (jarak minimum 18 minggu). Pita kuning-emas untuk WCL historis dan
  pita putus-putus untuk jendela berikutnya (minggu ke-28–32, extended s.d. 34).
- **4YCL (1D & 1W):** crypto memakai jangkar Bitcoin 2015-01-14, 2018-12-15, 2022-11-21 yang diulang tiap ~1.460 hari;
  aset lain memakai major low terdeteksi (low terendah, jendela ~180–220 minggu). Shading hijau untuk fase Bull ~3 tahun,
  merah untuk Bear ~1 tahun; WCL dalam ±16 minggu dari target 4YCL diberi badge `4YCL`.
- **HUD Multi-Cycle:** `DCL · Bar 32/35–65`, `WCL · Mgg 29/28–34`, dan `4Y · Bear · Sisa ~12h` atau `4Y · Zona Bottom`,
  dengan tooltip status DSS harian/mingguan. HUD juga tampil saat indikator DSS aktif di 1D/1W.

Semua deteksi hanya memakai bar yang tampil (Bar Replay ikut), dan proyeksi siklus serta batas fase 4 tahun adalah
**estimasi siklikal edukatif, bukan sinyal pasti**.

### Lunar Cycle Lab v1.4 (`src/lib/quant/lunarCycle.ts`)

Modul eksperimen fase bulan yang murni matematis (metode Jean Meeus, siklus sinodik 29,530588861 hari plus koreksi
M, M′, F, Ω; selisih dari tabel NASA umumnya hanya beberapa menit). `computeLunarEvents` memberi New Moon & Full Moon
dalam rentang data plus proyeksi 35 hari, `getLunarStatus` memberi fase, iluminasi, dan event berikutnya, dan
`isNearMoonPhase` mengecek jendela ±1,5 hari (fase yang jatuh di akhir pekan tetap tertangkap di hari bursa terdekat).
Di tombol **Cycles**, chip **Moon** (default mati) menampilkan garis putus-putus indigo (New Moon) dan kuning-emas
(Full Moon) dengan ikon bulan kecil, serta pill HUD seperti `🌑 New Moon · Aktif` atau `🌒 Waxing · FM ~6h`. Strategi
backtest ke-7 **Moon Phase + Rejection** menguji hipotesis lunar secara objektif (entry rejection bullish di jendela
New Moon dengan close > 95% SMA50; exit di jendela Full Moon, SL −1,5×ATR, TP +3×ATR, atau setelah 16 bar).
Semuanya **estimasi fase bulan astronomis untuk riset siklikal objektif, bukan sinyal pasti**.

### SMC Structure Lab v1.5 (`src/lib/quant/smcStructure.ts`, `SmcOverlay.tsx`)

Deteksi struktur ICT / Smart Money Concepts yang murni deterministik dan tanpa look-ahead, aktif di **semua timeframe**.
`analyzeSmcStructure(bars)` memetakan BOS/CHoCH dari swing pivot terkonfirmasi (5 bar kiri, 3 bar kanan; pivot baru
dipakai sejak p + 3) dan **close** candle, bukan wick; Fair Value Gap 3 candle dengan lebar minimal 0,25×ATR(14) yang
dimitigasi saat harga menyentuh 50% (CE); Order Block dari candle berlawanan terakhir (maks. 8 bar mundur) sebelum
candle pemecah struktur dengan body ≥ 1,2×ATR(14), lengkap dengan status mitigasi/invalidasi; serta dealing range 40 bar
(Premium/Discount, Equilibrium 50%, dan zona OTE yang mengikuti tren). Tombol **SMC** di toolbar (di sebelah Cycles)
menampilkan chip **BOS/CHoCH · FVG · OB · P/D** dan pill HUD seperti `SMC · Bullish · Discount (34%)`. Overlay hanya
menutupi main pane dan memanggil `logicalToCoordinate` dengan indeks bulat (aman untuk LWC v5). Strategi backtest ke-8
**SMC Sweep + FVG/OB** menguji ide ini secara objektif (entry di Discount saat liquidity sweep low 20 bar di-reclaim atau
retest Bullish FVG ≤ 15 bar dengan konfirmasi close naik; exit di ≥ 85% range, Bearish FVG kuat, SL −1,5×ATR,
TP +3×ATR, atau setelah 25 bar). **Deteksi struktur ICT/SMC deterministik untuk riset objektif, bukan sinyal pasti.**

### Mode Pasar IHSG (`src/lib/quant/marketRegime.ts`)

Dari OHLC harian 1Y `^JKSE` (registry `INDEX:COMPOSITE`): CRASH bila drawdown dari high 60 hari > 14% atau turun > 7%
dalam 5 hari; BEARISH bila close < EMA50 dan EMA20 < EMA50, atau drawdown ≥ 8%; CAUTIOUS bila close < EMA20 / EMA50 atau
drawdown ≥ 4%; selain itu NORMAL. Banner tampil di Markets (scope ALL dan IDX) dengan badge warna dan satu kalimat panduan
risiko; hanya dari data live.

### Kalkulator Bandar (`src/lib/quant/bandarCalculator.ts`, `BandarCalculatorModal.tsx`)

Tempel broker summary (tab, CSV, titik koma, `|`, atau spasi) dengan kolom Broker, BuyVal, BuyAvg, SellVal, SellAvg; angka
format Indonesia/Inggris dan sufiks `M`/`B`/`jt` dikenali. Hasil: net buy/sell per broker (broker kembar digabung),
konsentrasi Top 1/3/5 (% net buy terhadap total net buy), status dari net Top 3 buyer − Top 3 seller terhadap total nilai
beli (≥ 20% BIG ACCUMULATION, ≥ 5% NORMAL ACCUMULATION, ≤ −5% / ≤ −20% distribusi, selain itu NEUTRAL), dan rata-rata harga
beli tertimbang Top 3 buyer + selisih % terhadap harga sekarang. Tipe `BrokerSummarySnapshot` siap diisi feed API.
Tombol **Muat Contoh BBCA** berisi angka fiktif untuk uji. Dibuka dari kartu Keputusan Setup di panel aset dan tombol
**Bandar** di toolbar Supercharts (saham IDX). Semua kartu analisis memuat disclaimer edukatif.

### Sinyal Combo 4-Way (`src/lib/quant/comboSignal.ts`)

Empat pilar, masing-masing lulus/tidak: **Aliran Uang** (status AKUMULASI atau skor ≥ 60), **Anomali Volume**
(relVol ≥ 1,5× rata-rata 20 bar), **Struktur Teknikal** (close > EMA20, skor ≥ 60, bukan COUNTER_TREND; untuk IDX juga
bias LONG karena BEI long-only), dan **Relative Strength** (return 20 bar melebihi IHSG). Bila `foreignNetBuy` diisi,
pilar keempat memakai data itu dan berlabel *Foreign Net Buy*; tanpa itu labelnya jujur *Proxy RS vs IHSG* dengan chip
`proxy`. Skor 0–4 → COMBO 4/4, COMBO 3/4, PARSIAL (2), LEMAH (0–1). `runQuant(bars, meta, { benchmarkBars })` mengisi
`QuantRun.combo`; `/api/market/quant` mengambil IHSG paralel untuk saham IDX (dipakai hanya bila live). Tampil di kartu
Keputusan Setup dan sebagai badge 4/4 · 3/4 di screener.

### Sympathy Screener (`src/lib/market/sympathy.ts`, `src/data/sympathyGroups.ts`, `SympathyPanel.tsx`)

10 grup (8 grup sesuai spesifikasi + Teknologi & Digital dan Properti). Leader = anggota dengan perubahan harian
tertinggi dan ≥ +2%; laggard = anggota di bawah leader dengan selisih ≥ 1,5 pp dan perubahan ≥ −1,5%. Tanpa leader:
"Belum ada leader aktif". Harga dari quote live, lalu `changePct` EOD bila tidak ada. Panel tampil di scope ALL dan IDX,
dengan filter grup, baris yang bisa diklik (buka panel aset), dan catatan "Sympathy play bersifat observasi korelasi
grup, bukan jaminan ikut naik."

### Universe & EOD scan (`src/data/idxUniverse.ts`, `src/lib/eod/`, `scripts/eod-scan.mjs`)

`IDX_UNIVERSE` berisi 96 saham (inti + semua anggota grup sympathy, tanpa duplikat). `npm run scan:eod` mengambil
`^JKSE` lalu tiap `<SIMBOL>.JK` dari Yahoo (1 tahun, harian; konkurensi 4, jeda 300 ms, timeout 12 detik), menjalankan
quant + money flow + gate keputusan + combo, dan menulis `public/data/eod-screener.json` (urut combo lalu skor; simbol
gagal dicatat di `failed`). Opsi: `--limit N`, `--symbols BBCA,BBRI`, `--out path`. Bila tidak ada satu simbol pun
berhasil, file tidak ditimpa dan skrip keluar dengan kode 1. Skrip memuat modul TypeScript lewat `runnerImport` Vite
(sudah ada sebagai dependensi Vitest), jadi tidak ada paket baru.

JSON awal di repo adalah struktur kosong yang valid; isinya terbentuk pada run pertama. `useEodScreener` membaca file
itu (cache 10 menit). Screener menggabungkan hasil EOD (harga live tetap diutamakan, saham universe di luar registry
ikut tampil untuk scope ALL/IDX), menampilkan stempel **EOD Scan · tanggal**, kolom Keputusan, serta filter Keputusan
(LAYAK/TUNGGU/HINDARI), Aliran Uang (AKUMULASI/NETRAL/DISTRIBUSI), dan Combo (Semua, ≥ 3/4, 4/4). Top Quant Setups memakai
hasil EOD bila ada. Tanpa data EOD, semua tampilan kembali ke perilaku sebelumnya.

`.github/workflows/eod-scan.yml` menjalankan scan setiap hari kerja pukul 12:30 UTC (19:30 WIB, setelah data EOD BEI lengkap) dan 00:30 UTC (07:30 WIB, sebelum laporan Telegram pagi)
dan lewat `workflow_dispatch`, lalu commit + push JSON bila berubah (`permissions: contents: write`).

### Bandingkan Semua Strategi

`compareAllStrategies(bars, baseConfig)` menjalankan semua strategi di `STRATEGIES` (EMA Cross, RSI Reversion, Breakout 20, Triple Barrier, IDX Pullback, Cycle DSS, Moon Phase + Rejection, SMC Sweep + FVG/OB) dengan
modal, sizing, fee, SL/TP, dan lot yang sama, urut Net Profit % tertinggi. Tombol **Bandingkan Semua** di panel Backtest
membuka tab **Perbandingan** (Strategi, Trade, W/L, Win Rate, Profit Factor, Net Profit %, Max DD %); klik baris memilih
strategi itu dan menampilkan marker-nya di chart.

### Dividen & aksi korporasi (`src/lib/market/corporateActions.ts`)

Chart Yahoo `range=5y&interval=1d&events=div,split` (tanpa crumb). `extractCorporateActions(chartJson, currentPrice)`
menghasilkan daftar dividen (ex-date, nominal, yield terhadap close H-1, perubahan close H-1 → ex-date), `ttmDividend`,
`dividendYieldPct`, `frequencyPerYear`, `lastExDate`, `avgExDateDropPct`, dan riwayat split (tanggal & rasio). Tanpa
dividen/split, daftar kosong dan metrik `null`.

### Snapshot fundamental (`src/lib/market/fundamentals.ts`, `FundamentalCard.tsx`)

`quoteSummary` Yahoo (modul `summaryDetail`, `defaultKeyStatistics`, `financialData`, `price`) dengan cookie + crumb
ringan (timeout 6 detik). Bila diblokir, respons tetap berisi aksi korporasi dengan `fundamentals: null`, tanpa angka
perkiraan. `evaluateFundamentalHealth` memberi label edukatif lintas sektor: PER ≤ 12 / PBV ≤ 1,5 dianggap murah,
PER > 25 / PBV > 3 mahal; MENARIK bila ada sinyal murah tanpa sinyal mahal dengan laba positif dan ROE ≥ 10% (bila
diketahui); MAHAL bila sinyal mahal tanpa sinyal murah atau laba negatif; BELUM TERSEDIA bila PER & PBV kosong. Bendera
kualitas: ROE, DER > 1,5×, margin bersih. Kartu tampil di panel aset untuk saham IDX & US, dengan tabel lipat riwayat
dividen & split.

### Radar Berita & Sentimen (`src/lib/news/`, `NewsSentimentPanel.tsx`)

Parser RSS 2.0 & Atom murni TypeScript: tag HTML dibuang, entitas di-decode, link hanya `http:`/`https:`. Sumber:
CNBC Indonesia (Market), Kontan (Investasi), Yahoo Finance (umum dan per simbol), diambil paralel dengan
`Promise.allSettled` dan timeout 6 detik per sumber; sumber yang gagal dilewati. Skor sentimen dari leksikon ID + EN
dengan negasi ("tidak", "not", …): skor ≥ 1 POSITIF, ≤ −1 NEGATIF. Ticker dicocokkan dengan `IDX_UNIVERSE` dan aset
aktif secara aman: kode harus huruf besar dan utuh, kode yang juga kata umum (BUKA, EMAS, …) perlu konteks seperti
`(BUKA)`, `BUKA.JK`, atau `saham BUKA`. Panel di Markets (scope ALL, IDX, US): bar proporsi sentimen, filter
Semua/Positif/Negatif/Aset Aktif, tag ticker yang membuka panel aset, dan link eksternal `rel="noopener noreferrer"`.
URL RSS publik dapat berubah sewaktu-waktu; ubah `NEWS_SOURCES` di `src/lib/news/service.ts` bila perlu.

### AI Analyst (`src/lib/ai/analyst.ts`, `AiAnalystModal.tsx`)

Tombol **AI Analyst** di panel aset dan toolbar Supercharts membuka modal dua tab. **AI Report Emiten** mengirim konteks
nyata aset (harga, Quant Profile, Money Flow, Decision Gate, Combo 4-Way, fundamental & dividen, judul berita terkait,
level Auto Setup/Quant) ke `POST /api/ai/analyze`. **Pembaca Laporan Keuangan** menerima teks/tabel yang ditempel
(format angka Indonesia & Inggris, satuan T/M/jt, `(123)` negatif, kolom periode berjalan & pembanding) atau tombol
**Muat Contoh** (angka fiktif), lalu menghitung net margin, ROE, DER, rasio utang terhadap aset, pertumbuhan pendapatan
& laba, dan kas operasi terhadap laba.

Provider dipilih dari env var server: `GEMINI_API_KEY` → `OPENAI_API_KEY` → `ANTHROPIC_API_KEY` (REST `fetch`, tanpa
paket SDK). Prompt meminta JSON dan hanya memakai data yang dikirim; judul berita ditandai sebagai kutipan, bukan
instruksi. Tanpa key, atau bila panggilan gagal/ditolak, hasilnya **Mode Analis Kuantitatif Lokal** yang deterministik.
Format keluaran: Ringkasan Eksekutif, Kekuatan Utama, Risiko & Perhatian, Rencana Level (Entry/SL/TP), Disclaimer
Edukatif.

### Bot Telegram (`src/lib/telegram/`, `/api/telegram/webhook`, `scripts/telegram-digest.mjs`)

Perintah: `/start`, `/help`, `/pasar` (mode pasar & sebaran status), `/top10`, `/cek KODE` (harga, status
LAYAK/TUNGGU/HINDARI, aliran uang, Combo 4-Way, Entry/SL/TP1, risiko %, R:R). Data dari `public/data/eod-screener.json`;
kode yang tidak ada di EOD dihitung dari OHLC harian live. Laporan pagi (`npm run telegram:digest`, atau
`-- --dry-run` untuk melihat pesan tanpa mengirim) berisi mode pasar IHSG, top LAYAK, top AKUMULASI / COMBO 4/4, dan
disclaimer. `.github/workflows/telegram-digest.yml` menjalankannya Senin–Jumat 08:15 WIB (`15 1 * * 1-5` UTC) dan lewat
`workflow_dispatch`.

Aktivasi singkat:
1. Buat bot di Telegram lewat @BotFather (`/newbot`) dan salin token-nya.
2. Kirim satu pesan ke bot (atau tambahkan bot ke grup), lalu ambil `chat.id` dari
   `https://api.telegram.org/bot<TOKEN>/getUpdates`.
3. Di Vercel, isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_WEBHOOK_SECRET` (string acak), lalu deploy ulang.
4. Daftarkan webhook sekali: `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://domain-anda/api/telegram/webhook&secret_token=<SECRET>`.
5. Untuk laporan pagi, tambahkan secrets repository GitHub `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`.

Tanpa `TELEGRAM_WEBHOOK_SECRET`, siapa pun yang tahu URL webhook bisa memicu balasan bot, jadi isi secret saat webhook
aktif.

### `/api/market/macro`

```
{ status: "live" | "partial" | "mock", updatedAt,
  sources: { bonds, economy, earnings, ipo, economicCalendar },   // "fallback" atau id adapter
  bonds: { countries[12], rows[{ country, tenor: 10Y|5Y|1Y, yield, chg1dBps, chg1mPct, chg3mPct, chg1yPct, history[] }] },
  economy: [{ countryCode, isoNumeric, name, continent, gdpYoY, cpiYoY, yield10Y, policyRate }],
  earnings: [{ date, market, symbol, name, period, session, epsEstimate, epsActual, surprisePct }],
  ipos: [{ symbol, name, market, exchange, status: Upcoming|Priced|Filed, date, priceLow, priceHigh, priceFinal, sharesOfferedM }],
  economicCalendar: { lastWeek, thisWeek, nextWeek: [{ utcTime, country, event, impact, previous, consensus, actual, surprisePct, verdict }] } }
```

- **Adapter** (`src/lib/macro/adapters/`): World Bank (GDP YoY `NY.GDP.MKTP.KD.ZG`, CPI YoY `FP.CPI.TOTL.ZG`, tanpa API key)
  dan FRED (`DGS10`, `DGS5`, `DGS1`, butuh `FRED_API_KEY`). Adapter menggabungkan data ke dataset cadangan; yang gagal
  atau nonaktif dilewati. Untuk menambah sumber (mis. Nasdaq untuk earnings/IPO), buat `MacroAdapter` baru dan
  daftarkan di `src/lib/market/macroService.ts`.
- **Dataset cadangan** (`src/data/macroData.ts`): level yield, GDP, CPI, dan policy rate adalah perkiraan; seri yield
  6 bulan disintesis deterministik; kalender earnings/IPO/ekonomi adalah data contoh dengan tanggal relatif minggu
  berjalan (nama perusahaan IPO fiktif). UI menandai blok cadangan dengan badge **CONTOH**.
- 1M/3M/1Y % pada Bond Yields = perubahan relatif level yield; `null` bila yield dasar < 0,05%.
- **Consensus Accuracy** (`src/lib/macro/calendar.ts`): surprise = (actual − consensus) / |consensus| × 100.
  INLINE bila |surprise| ≤ 3%, selain itu BEAT/MISS (dibalik untuk pengangguran & klaim). KPI: porsi |surprise| ≤ 3%,
  porsi ≤ 10%, jumlah Beat/Inline/Miss, rata-rata |surprise| — dihitung dari event yang sudah rilis pada filter aktif.
- **Peta inflasi**: SVG lokal dari Natural Earth 1:110m (`src/data/geo/worldMap.ts`, dibuat oleh
  `scripts/build-world-map.py`), tanpa tile server. Skala: <2%, 2–3,5%, 3,5–5,5%, 5,5–10%, ≥10%, No Data.

## Auth & profil lokal

- **Profil lokal** (default): isi nama & email di modal Sign in. Header menampilkan inisial; klik untuk melihat akun
  dan Sign out. Favorit watchlist disimpan per akun di `localStorage` (`terminal-pasar:auth`): akun baru mewarisi
  favorit tamu, perubahan favorit selama masuk tersimpan ke akun, dan Sign out memulihkan favorit tamu.
  Profil lokal hanya ada di browser tersebut; tidak ada data yang dikirim ke server.
- `GET /api/auth/config` memberi tahu client apakah kredensial Google tersedia (nilai rahasia tidak dikirim).

### Google Sign-In (produksi)

1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** (Web application).
   Authorized redirect URI: `https://domain-anda/api/auth/callback/google`.
2. Isi `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `AUTH_SECRET` (`openssl rand -base64 32`) di `.env.local`
   atau environment hosting. Modal Sign in akan menampilkan bahwa kredensial terdeteksi.
3. Pasang Auth.js: `npm install next-auth@beta`, buat `src/auth.ts` dengan provider Google, dan route
   `src/app/api/auth/[...nextauth]/route.ts` yang mengekspor `GET`/`POST` dari handler Auth.js.
4. Di `SignInModal`, aktifkan tombol Google untuk memanggil `signIn("google")`, lalu petakan sesi Google ke
   `AuthUser` (`provider: "google"`) di `useAuthStore` agar sinkronisasi favorit per akun tetap berjalan.

Langkah 3–4 belum disertakan di repo supaya build tidak bergantung pada paket tambahan.

## Data & atribusi

Harga: Binance & Yahoo Finance (bisa tertunda). Macro: World Bank, FRED. Peta: Natural Earth via
`world-atlas` (ISC, © Mike Bostock). Chart: TradingView Lightweight Charts (Apache 2.0).
Bila sumber tidak dapat dijangkau, aplikasi memakai data cadangan dan menandainya (status `mock`, badge CONTOH).

## Test

`npm test` menjalankan Vitest untuk modul murni: provider & cache pasar, screener/movers, indikator TA,
range ↔ interval, drawing, Quant Engine (scoring, pola, triple-barrier, cone, service), macro (filter wilayah/tenor
Bond Yields, KPI Consensus Accuracy, skala warna inflasi, geometri peta, dataset & adapter), dan auth store
(sign in, sign out, favorit per akun, persistensi), pencarian universal (filter kategori, dedupe, pemetaan `.JK` → IDX,
fallback saat provider gagal), resolver ticker dinamis di ohlc/quant, serta Strategy Backtester (8 strategi, biaya
beli/jual, lot 100 IDX, SL menang bila SL & TP di candle yang sama, KPI dan equity curve). Fase 8 menambah test Bar Replay
(BUY/SELL, lot 100, fee, SL/TP otomatis, rekap Win/Loss), `compareAllStrategies`, range default baru, batch `endTime`
Binance + penggabungan tanpa duplikasi, dan parser stream kline. Fase 9 menambah test Auto Setup adaptif (SCALP vs SWING,
fraksi BEI, override), position sizing (lot 100, batas saldo, fee, net TP1/TP2/SL), dan analytics jurnal (KPI, breakdown,
CSV, konversi trade replay). Juga `higherTimeframeFor`, override arah LONG/SHORT, dan `evaluateMtfAlignment`. Fase 10 menambah test money flow
(CMF20, OBV & divergensi, VSA, turnover), gate keputusan (semua gate, ARA/ARB, IDX long-only), mode pasar (4 mode), dan
kalkulator bandar (parser, Top 1/3/5, rata-rata bandar). Fase 11 menambah test Combo 4-Way
(empat pilar, label skor, override foreign net buy, integrasi `runQuant`), sympathy (leader/laggard, tanpa leader, grup ⊂
universe, ukuran 80–100 tanpa duplikat), dan EOD screener (validitas JSON publik, parser toleran, stempel tanggal, merge
live/EOD/ekstra, filter, `runEodScan` dengan fetch tiruan). Perbaikan Auto Setup menambah test
`useClosedCandle` (level identik meski close candle live berubah), `evaluateSetupProgress` LONG & SHORT (termasuk SL menang
di candle yang sama), `lockSetup`/`unlockSetup` per `${assetKey}:${interval}` (maks 50, persist), dan penggabungan candle
stream yang sudah tutup. Kotak posisi menambah test
`updateSetupLevel` (geser keempat level LONG & SHORT, fraksi BEI, anti-terbalik, R:R & persen ulang). Efek suara menambah test
`soundFx` (aman tanpa AudioContext, tidak bunyi saat mati/volume 0, oscillator & amplop ketujuh efek dengan AudioContext
tiruan, `resume()` saat suspended, edge-trigger transisi status, suara tutup posisi replay) dan `useSoundStore`. Fase 12–13 menambah test
aksi korporasi (dividen, TTM, yield, frekuensi, penurunan ex-date, split, data kosong), fundamental (parser quoteSummary,
label valuasi, service dengan crumb tiruan dan saat diblokir), RSS (RSS 2.0, Atom, CDATA, entitas, link tidak aman),
sentimen & ticker, AI Analyst (mode lokal, pembaca laporan keuangan, prompt, pemilihan provider dengan fetch tiruan), dan
format Telegram (laporan pagi, `/cek`, `/top10`, `/pasar`, webhook dan secret).
