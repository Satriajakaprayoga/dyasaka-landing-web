"use client";

import { Moon, Sun } from "lucide-react";
import { useAdminTheme } from "./useAdminTheme";

export default function ThemeToggle() {
  const { dark, setDark } = useAdminTheme();

  return (
    <label
      title={dark ? "Tema gelap aktif" : "Tema terang aktif"}
      className="inline-flex h-8 cursor-pointer select-none items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      <span className="hidden sm:inline">Tema Gelap</span>
      <span className="relative inline-flex h-5 w-9 shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={dark}
          onChange={(event) => setDark(event.target.checked)}
          aria-label="Tema gelap"
        />
        <span className="h-5 w-9 rounded-full bg-muted-foreground/30 transition-colors peer-checked:bg-[#db2777] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#db2777]" />
        <span className="pointer-events-none absolute left-0.5 flex size-4 translate-x-0 items-center justify-center rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4">
          {dark ? (
            <Moon className="size-2.5 text-slate-700" aria-hidden="true" />
          ) : (
            <Sun className="size-2.5 text-amber-500" aria-hidden="true" />
          )}
        </span>
      </span>
    </label>
  );
}
