"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ScriptureReader } from "@/components/ScriptureReader";
import type {
  DailyReadingsResponse,
  DailyState,
  PocketAnchor,
  UserProfileSettings,
} from "@/lib/types";

export default function StandaloneScripturePage() {
  const [data, setData] = useState<DailyReadingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<DailyState | null>(null);
  const [settings, setSettings] = useState<UserProfileSettings | null>(null);

  const loadReadings = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(refresh ? "/api/readings?refresh=1" : "/api/readings");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load readings.");
      setData(json);
      if (json.needsPreload && json.dateKey) {
        const flagKey = `oneday_preload_${json.dateKey}`;
        if (!sessionStorage.getItem(flagKey)) {
          sessionStorage.setItem(flagKey, "1");
          fetch("/api/preload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target: "today", includeAudio: false }),
          })
            .then((r) => (r.ok ? fetch("/api/readings") : null))
            .then((r) => (r && r.ok ? r.json() : null))
            .then((fresh) => {
              if (fresh) setData(fresh);
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load readings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReadings(false);
    fetch("/api/daily-state")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setDaily(d);
      });
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s?.settings) setSettings(s.settings);
      });
  }, []);

  const handleSaveAnchor = async (anchor: PocketAnchor | null) => {
    const res = await fetch("/api/daily-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dateKey: data?.dateKey || daily?.dateKey,
        pocketAnchor: anchor ? { text: anchor.text, source: anchor.source } : null,
      }),
    });
    if (res.ok) {
      setDaily((prev) => (prev ? { ...prev, pocketAnchor: anchor } : prev));
    }
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <Link href="/" className="btn-quiet text-xs pl-0">
            <ArrowLeft className="w-3.5 h-3.5" />
            Today
          </Link>
          <span className="text-xs text-[var(--muted)]">
            Scripture outside practice
          </span>
        </div>

        <section className="surface-card space-y-6">
          <ScriptureReader
            data={data}
            loading={loading}
            error={error}
            onRetryReadings={() => loadReadings(true)}
            pocketAnchor={daily?.pocketAnchor || null}
            onSavePocketAnchor={handleSaveAnchor}
            preferredVoice={settings?.ttsVoice}
            preferredSpeed={settings?.ttsSpeed}
          />

          <div className="pt-5 border-t border-[var(--border)] flex flex-col sm:flex-row gap-3">
            <Link href="/reflection" className="btn-primary flex-1">
              <span>Open reflection journal</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/practice" className="btn-secondary justify-center">
              Start full sitting
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
