"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { resolveAutoTheme } from "@/lib/sast";
import type { ThemeMode } from "@/lib/types";

interface ThemeContextValue {
  mode: ThemeMode;
  resolved: "dark" | "light";
  setMode: (next: ThemeMode, persist?: boolean) => void;
  cycleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "auto",
  resolved: "dark",
  setMode: () => {},
  cycleMode: () => {},
});

const STORAGE_KEY = "oneday_theme_mode";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("auto");
  const [resolved, setResolved] = useState<"dark" | "light">("dark");

  const applyTheme = (targetMode: ThemeMode) => {
    const nextResolved =
      targetMode === "auto" ? resolveAutoTheme(new Date()) : targetMode;
    setResolved(nextResolved);
    document.documentElement.setAttribute("data-theme", nextResolved);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        "content",
        nextResolved === "dark" ? "#11100F" : "#F7F4EE"
      );
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    const initial: ThemeMode =
      stored === "dark" || stored === "light" || stored === "auto"
        ? stored
        : "auto";
    setModeState(initial);
    applyTheme(initial);

    // Re-check every 10 minutes so crossing 06:00 or 19:00 SAST transitions automatically.
    const interval = setInterval(() => {
      const current = (localStorage.getItem(STORAGE_KEY) as ThemeMode) || "auto";
      if (current === "auto") applyTheme("auto");
    }, 10 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  const setMode = (next: ThemeMode, persist = true) => {
    setModeState(next);
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
    if (persist) {
      fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themeMode: next }),
      }).catch(() => {});
    }
  };

  const cycleMode = () => {
    const order: ThemeMode[] = ["auto", "dark", "light"];
    const next = order[(order.indexOf(mode) + 1) % order.length];
    setMode(next, true);
  };

  return (
    <ThemeContext.Provider value={{ mode, resolved, setMode, cycleMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
