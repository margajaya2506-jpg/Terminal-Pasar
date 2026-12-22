"use client";

import { useState } from "react";
import { Bell, BookOpen, Newspaper, PanelRightClose, PanelRightOpen, Search, Star } from "lucide-react";
import { JournalModal } from "@/components/modals/JournalModal";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { useTerminalStore } from "@/store/useTerminalStore";

export function SidebarRail() {
  const open = useTerminalStore((s) => s.sidebarOpen);
  const toggleSidebar = useTerminalStore((s) => s.toggleSidebar);
  const showFavorites = useTerminalStore((s) => s.showFavorites);
  const favActive = useTerminalStore((s) => s.sidebarOpen && s.watchlistTab === "fav");
  const openSearch = useTerminalStore((s) => s.openSearch);
  const [journalOpen, setJournalOpen] = useState(false);

  return (
    <div className="z-20 flex w-11 shrink-0 flex-col items-center gap-1 border-l border-line bg-panel py-2">
      <IconButton
        label={open ? "Sembunyikan watchlist ( ] )" : "Tampilkan watchlist ( ] )"}
        active={open}
        onClick={toggleSidebar}
      >
        {open ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
      </IconButton>
      <IconButton label="Watchlist ★ Fav" active={favActive} onClick={showFavorites}>
        <Star className="h-4 w-4" />
      </IconButton>
      <IconButton label="Cari simbol (Ctrl+K)" onClick={() => openSearch("navigate")}>
        <Search className="h-4 w-4" />
      </IconButton>
      <IconButton label="Trading Journal" active={journalOpen} onClick={() => setJournalOpen(true)}>
        <BookOpen className="h-4 w-4" />
      </IconButton>
      <span className="my-1 h-px w-6 bg-line" />
      <IconButton label="Alerts (fase berikutnya)" disabled className="opacity-40 hover:bg-transparent">
        <Bell className="h-4 w-4" />
      </IconButton>
      <IconButton label="News (fase berikutnya)" disabled className="opacity-40 hover:bg-transparent">
        <Newspaper className="h-4 w-4" />
      </IconButton>
      <div className="mt-auto" title="Shortcut buka/tutup sidebar">
        <Kbd>]</Kbd>
      </div>
      <JournalModal open={journalOpen} onClose={() => setJournalOpen(false)} />
    </div>
  );
}
