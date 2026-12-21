"use client";

import { useEffect } from "react";
import { useTerminalStore } from "@/store/useTerminalStore";

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/**
 * Shortcut global:
 *  - Ctrl/⌘ + K : buka/tutup Command Palette
 *  - ]          : buka/tutup sidebar watchlist
 */
export function useGlobalShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useTerminalStore.getState();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (state.searchOpen) state.closeSearch();
        else state.openSearch("navigate");
        return;
      }

      if (e.key === "]" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isTypingTarget(e.target) || state.searchOpen || state.signInOpen) return;
        e.preventDefault();
        state.toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
