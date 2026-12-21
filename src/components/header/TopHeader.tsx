"use client";

import { LogIn } from "lucide-react";
import type { MarketScopeId } from "@/data/mockMarketData";
import type { RouteState } from "@/lib/routing";
import { useAuthStore } from "@/store/useAuthStore";
import { useTerminalStore } from "@/store/useTerminalStore";
import { Brand } from "./Brand";
import { LiveIndicator } from "./LiveIndicator";
import { MainNav } from "./MainNav";
import { SearchTrigger } from "./SearchTrigger";
import { ThemeToggle } from "./ThemeToggle";

interface TopHeaderProps {
  route: RouteState;
  onHome: () => void;
  onMarkets: (scope: MarketScopeId) => void;
  onSuperchart: () => void;
}

export function TopHeader({ route, onHome, onMarkets, onSuperchart }: TopHeaderProps) {
  const setSignInOpen = useTerminalStore((s) => s.setSignInOpen);
  const user = useAuthStore((s) => s.user);

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <Brand onClick={onHome} />
      <SearchTrigger />
      <div className="mx-1 hidden h-5 w-px bg-line md:block" />
      <div className="flex min-w-0 flex-1 items-center">
        <MainNav route={route} onMarkets={onMarkets} onSuperchart={onSuperchart} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <LiveIndicator />
        <ThemeToggle />
        {user ? (
          <button
            type="button"
            onClick={() => setSignInOpen(true)}
            title={`${user.name} · ${user.email}`}
            aria-label={`Akun ${user.name}`}
            data-testid="account-avatar"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1"
          >
            {user.initials}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSignInOpen(true)}
            className="flex h-8 items-center gap-1.5 rounded-md border border-line-strong px-2.5 text-xs font-medium text-fg transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign in</span>
          </button>
        )}
      </div>
    </header>
  );
}
