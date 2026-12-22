"use client";

import { Moon, Sun } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { useTerminalStore } from "@/store/useTerminalStore";

export function ThemeToggle() {
  const theme = useTerminalStore((s) => s.theme);
  const toggleTheme = useTerminalStore((s) => s.toggleTheme);
  const isDark = theme === "dark";
  return (
    <IconButton label={isDark ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"} onClick={toggleTheme}>
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </IconButton>
  );
}
