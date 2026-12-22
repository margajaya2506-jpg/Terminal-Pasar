"use client";

import { useEffect, useState } from "react";
import type { ChartInterval, OhlcBar } from "@/data/types";
import { binanceKlineStreamUrl, parseKlineMessage } from "@/lib/market/binanceStream";

export interface BinanceStreamState {
  connected: boolean;
  /** Candle terakhir dari stream (null sebelum pesan pertama). */
  bar: OhlcBar | null;
  /** Candle stream yang sudah tutup sejak koneksi dibuka (nilai final terakhir, urut waktu, maks 500). */
  closed: OhlcBar[];
}

/** Batas candle tutup dari stream yang disimpan di memori. */
export const MAX_STREAM_CLOSED = 500;

const NO_CLOSED: OhlcBar[] = [];

/** Pesan stream baru: bila waktunya lebih baru, candle sebelumnya dianggap tutup dan dipindah ke `closed`. */
export function nextStreamState(prev: { bar: OhlcBar | null; closed: OhlcBar[] }, bar: OhlcBar): { bar: OhlcBar; closed: OhlcBar[] } {
  if (prev.bar && bar.time > prev.bar.time) return { bar, closed: [...prev.closed, prev.bar].slice(-MAX_STREAM_CLOSED) };
  if (prev.bar && bar.time < prev.bar.time) return { bar: prev.bar, closed: prev.closed };
  return { bar, closed: prev.closed };
}

/** Jeda sebelum mencoba sambung ulang; berhenti diam-diam setelah percobaan habis (mis. jaringan memblokir). */
export const STREAM_RETRY_MS = [2_000, 5_000, 15_000] as const;

/**
 * Stream candle live Binance lewat WebSocket browser. Aktif hanya bila `enabled` dan simbol valid.
 * Koneksi ditutup bersih saat simbol/interval berubah, `enabled` mati, atau komponen unmount.
 * Bila WebSocket tidak tersedia/diblokir, hook diam-diam tetap `connected: false` (chart tetap memakai polling REST).
 */
export function useBinanceStream(providerSymbol: string | null | undefined, interval: ChartInterval, enabled: boolean): BinanceStreamState {
  const url = enabled && providerSymbol ? binanceKlineStreamUrl(providerSymbol, interval) : null;
  // `url` ikut disimpan agar bar dari stream lama (simbol/interval sebelumnya) tidak pernah dipakai.
  const [state, setState] = useState<BinanceStreamState & { url: string | null }>({ connected: false, bar: null, closed: NO_CLOSED, url: null });

  useEffect(() => {
    setState({ connected: false, bar: null, closed: NO_CLOSED, url });
    if (!url || typeof WebSocket === "undefined") return;
    const expect = providerSymbol ?? undefined;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(url);
      } catch {
        return; // diblokir / URL ditolak: diam-diam pakai polling saja.
      }
      const sock = ws;
      sock.onopen = () => {
        attempts = 0;
        if (!disposed) setState((s) => ({ ...s, url, connected: true }));
      };
      sock.onmessage = (ev: MessageEvent) => {
        const bar = parseKlineMessage(ev.data, expect);
        if (bar && !disposed) setState((s) => ({ ...(s.url === url ? nextStreamState(s, bar) : { bar, closed: NO_CLOSED }), connected: true, url }));
      };
      sock.onerror = () => {
        /* onclose menyusul; tidak ada log agar konsol bersih saat jaringan memblokir */
      };
      sock.onclose = () => {
        if (disposed) return;
        setState((s) => ({ ...s, connected: false }));
        const wait = STREAM_RETRY_MS[attempts];
        attempts += 1;
        if (wait !== undefined) retry = setTimeout(connect, wait);
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      if (ws) {
        ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* sudah tertutup */
        }
      }
    };
  }, [url, providerSymbol]);

  return url && state.url === url ? { connected: state.connected, bar: state.bar, closed: state.closed } : { connected: false, bar: null, closed: NO_CLOSED };
}
