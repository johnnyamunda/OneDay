"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ReflectionForm } from "@/components/ReflectionForm";
import { formatSASTDisplayDate, getDateKeySAST } from "@/lib/sast";
import type { DailyReadingsResponse, ReflectionEntry } from "@/lib/types";

export default function StandaloneReflectionPage() {
  const [dateKey, setDateKey] = useState(getDateKeySAST());
  const [reflection, setReflection] = useState<ReflectionEntry>({
    practiceDate: dateKey,
    q1: "",
    q2: "",
    q3: "",
  });
  const [readings, setReadings] = useState<DailyReadingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/daily-state").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/readings").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, r]) => {
        if (d) {
          setDateKey(d.dateKey);
          setReflection(d.todayReflection);
        }
        if (r) setReadings(r);
      })
      .finally(() => setLoading(false));
  }, []);

  const persist = async (next: ReflectionEntry) => {
    setSaveState("saving");
    try {
      await fetch("/api/daily-state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey, reflection: next }),
      });
      setSaveState("saved");
    } catch {
      setSaveState("idle");
    }
  };

  const handleChange = (patch: Partial<ReflectionEntry>) => {
    const next = { ...reflection, ...patch };
    setReflection(next);
    setSaveState("idle");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => persist(next), 900);
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <Link href="/" className="btn-quiet text-xs pl-0">
            <ArrowLeft className="w-3.5 h-3.5" />
            Today
          </Link>
          <span className="text-xs text-[var(--muted)] inline-flex items-center gap-1">
            {saveState === "saving" ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                Saving...
              </>
            ) : saveState === "saved" ? (
              <>
                <Check className="w-3 h-3 text-[var(--success)]" />
                Saved
              </>
            ) : (
              "Auto-saves as you write"
            )}
          </span>
        </div>

        <section className="surface-card space-y-6">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              Reflection journal
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              {formatSASTDisplayDate(dateKey)} — open anytime, inside or outside your morning sitting.
            </p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-[var(--muted)]">
              Loading today&apos;s entry...
            </div>
          ) : (
            <>
              <ReflectionForm
                reflection={reflection}
                onChange={handleChange}
                onClearCue={() => handleChange({ selectedAngleCue: null })}
                readings={readings?.readings}
                dateKey={readings?.dateKey || dateKey}
                preloadedAngles={readings?.entryAngles}
              />
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => persist(reflection)}
                  className="btn-primary flex-1"
                >
                  Save journal entry
                </button>
                <Link href="/scripture" className="btn-secondary justify-center">
                  Read today&apos;s Scripture
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
