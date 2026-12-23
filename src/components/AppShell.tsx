"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sun,
  Circle,
  BarChart3,
  Settings,
  Moon,
  Clock,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";

export function AppShell({
  children,
  hideNav = false,
}: {
  children: React.ReactNode;
  hideNav?: boolean;
}) {
  const pathname = usePathname();
  const { mode, resolved, cycleMode } = useTheme();

  useEffect(() => {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const navItems = [
    { href: "/", label: "Today", icon: Sun },
    { href: "/practice", label: "Practice", icon: Circle },
    { href: "/history", label: "History", icon: BarChart3 },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  const themeLabel =
    mode === "auto"
      ? `Auto (${resolved === "dark" ? "Candlelight" : "Paper"})`
      : mode === "dark"
        ? "Candlelight"
        : "Paper";

  return (
    <div className="min-h-screen flex flex-col">
      {!hideNav && (
        <header className="w-full max-w-2xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between">
          <Link
            href="/"
            className="font-serif-book text-2xl tracking-wide font-medium text-[var(--text)]"
          >
            OneDay
          </Link>
          <button
            onClick={cycleMode}
            className="btn-quiet text-xs"
            title="Cycle theme: Auto (SAST) / Candlelight / Paper"
            aria-label={`Switch theme (current: ${themeLabel})`}
          >
            {mode === "auto" ? (
              <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
            ) : resolved === "dark" ? (
              <Moon className="w-3.5 h-3.5 text-[var(--accent)]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <span>{themeLabel}</span>
          </button>
        </header>
      )}

      <main
        className={`flex-1 w-full max-w-2xl mx-auto px-4 sm:px-5 pt-2 ${
          hideNav ? "pb-8" : "pb-28"
        }`}
      >
        {children}
      </main>

      {!hideNav && (
        <nav
          className="fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="max-w-2xl mx-auto flex justify-around py-2.5 px-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center gap-1 px-4 py-1 rounded-xl text-[11px] font-medium transition-colors ${
                    active
                      ? "text-[var(--accent)]"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={active ? 2 : 1.5} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
