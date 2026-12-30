"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  ChevronRight,
  Loader2,
  X,
  Edit3,
  Flame,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { VoicePlayer } from "@/components/VoicePlayer";
import { formatSASTDisplayDate, getDateKeySAST, isSaturdaySAST, isSundaySAST } from "@/lib/sast";
import type {
  DailyReadingsResponse,
  DailyState,
  UserProfileSettings,
} from "@/lib/types";

export default function TodayPage() {
  const [daily, setDaily] = useState<DailyState | null>(null);
  const [readings, setReadings] = useState<DailyReadingsResponse | null>(null);
  const [settings, setSettings] = useState<UserProfileSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasDraftPractice, setHasDraftPractice] = useState(false);

  const [editingAnchor, setEditingAnchor] = useState(false);
  const [anchorDraft, setAnchorDraft] = useState("");

  useEffect(() => {
    setHasDraftPractice(Boolean(localStorage.getItem("oneday_v2_active_session")));
    Promise.all([
      fetch("/api/daily-state").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/readings").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/settings").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, r, s]) => {
        if (d) {
          setDaily(d);
          setAnchorDraft(d.pocketAnchor?.text || "");
        }
        if (r) {
          setReadings(r);
          if (r.needsPreload && r.dateKey) {
            const flagKey = `oneday_preload_${r.dateKey}`;
            if (!sessionStorage.getItem(flagKey)) {
              sessionStorage.setItem(flagKey, "1");
              fetch("/api/preload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ target: "today", includeAudio: false }),
              })
                .then((res) => (res.ok ? fetch("/api/readings") : null))
                .then((refRes) => (refRes && refRes.ok ? refRes.json() : null))
                .then((fresh) => {
                  if (fresh) setReadings(fresh);
                })
                .catch(() => {});
            }
          }
        }
        if (s?.settings) setSettings(s.settings);
      })
      .finally(() => setLoading(false));
  }, []);

  const dateKey = daily?.dateKey || getDateKeySAST();
  const displayDate = formatSASTDisplayDate(dateKey);
  const isSat = readings?.isSaturday ?? isSaturdaySAST(dateKey);
  const isSun = readings?.isSunday ?? isSundaySAST(dateKey);

  const savePocketAnchor = async (next: { text: string; source?: string } | null) => {
    const res = await fetch("/api/daily-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dateKey, pocketAnchor: next }),
    });
    if (res.ok) {
      setDaily((prev) =>
        prev
          ? {
              ...prev,
              pocketAnchor: next
                ? { text: next.text, source: next.source || "Scripture", date: dateKey }
                : null,
            }
          : prev
      );
      setEditingAnchor(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Date & Unbroken Streak Line */}
        <div className="flex items-baseline justify-between gap-2 px-1">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              {displayDate}
            </h1>
            {readings?.liturgicalTitle && (
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {readings.liturgicalTitle}
              </p>
            )}
          </div>
          {daily && daily.currentStreak > 0 && (
            <Link
              href="/history"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] text-xs font-medium text-[var(--accent)] tabular-nums shrink-0"
              title="Unified unbroken streak"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{daily.currentStreak.toLocaleString()} days</span>
            </Link>
          )}
        </div>

        {loading ? (
          <div className="surface-card py-12 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            <span>Gathering today&apos;s stillness...</span>
          </div>
        ) : (
          <>
            {/* Pocket Anchor (Ruminatio) */}
            {daily?.pocketAnchor?.text && !editingAnchor ? (
              <div className="anchor-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                    <Bookmark className="w-3.5 h-3.5" />
                    Pocket Anchor (Ruminatio)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorDraft(daily.pocketAnchor?.text || "");
                        setEditingAnchor(true);
                      }}
                      className="btn-quiet py-1 px-2 text-xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => savePocketAnchor(null)}
                      className="btn-quiet py-1 px-1.5 text-xs hover:text-[var(--danger)]"
                      aria-label="Clear pocket anchor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="font-serif-book text-xl leading-relaxed text-[var(--text)]">
                  “{daily.pocketAnchor.text}”
                </p>
                <div className="text-xs text-[var(--muted)]">
                  {daily.pocketAnchor.source}
                </div>
              </div>
            ) : (
              <div className="anchor-card-empty space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--accent)]">
                    Pocket Anchor (Ruminatio)
                  </span>
                  {!editingAnchor && (
                    <button
                      type="button"
                      onClick={() => setEditingAnchor(true)}
                      className="btn-quiet py-1 px-2 text-xs text-[var(--accent)]"
                    >
                      + Set anchor
                    </button>
                  )}
                </div>
                {editingAnchor ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (anchorDraft.trim()) {
                        savePocketAnchor({
                          text: anchorDraft.trim(),
                          source: "Scripture",
                        });
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      className="input-field flex-1 text-sm"
                      placeholder="One Scripture line to hold in mind today..."
                      value={anchorDraft}
                      onChange={(e) => setAnchorDraft(e.target.value)}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button type="submit" className="btn-secondary text-sm">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAnchor(false)}
                        className="btn-quiet text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm text-[var(--muted)]">
                    No verse pinned yet today. Choose a phrase while reading to carry with you.
                  </p>
                )}
              </div>
            )}

            {/* Today's Sitting Card */}
            <section className="surface-card space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-serif-book text-2xl font-medium">
                    Today&apos;s sitting
                  </h2>
                  <p className="text-sm text-[var(--muted)] mt-0.5">
                    Scripture, prayer, stillness, and one daily intention.
                  </p>
                </div>
                {daily?.practicedToday && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--success)] bg-[var(--surface-soft)] px-2.5 py-1 rounded-full shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    Sealed
                  </span>
                )}
              </div>

              <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                <Link
                  href="/scripture"
                  className="flex items-center justify-between py-3.5 gap-3 group"
                >
                  <div>
                    <div className="text-[0.96rem] font-medium text-[var(--text)]">
                      1. Scripture &amp; reflection
                    </div>
                    {isSat && (
                      <div className="text-xs text-[var(--accent)] mt-0.5">
                        Saturday Reading included today
                      </div>
                    )}
                    {isSun && (
                      <div className="text-xs text-[var(--accent)] mt-0.5">
                        Sunday homily from Bishop Barron available
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-[var(--accent)] inline-flex items-center gap-0.5 shrink-0">
                    Open readings <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </Link>

                <div className="flex items-center justify-between py-3.5 gap-3">
                  <span className="text-[0.96rem] text-[var(--text)]">
                    2. Serenity &amp; personal prayer
                  </span>
                  <span className="text-xs text-[var(--muted)]">Surrender</span>
                </div>

                <div className="flex items-center justify-between py-3.5 gap-3">
                  <span className="text-[0.96rem] text-[var(--text)]">
                    3. Jesus Prayer &amp; meditation
                  </span>
                  <span className="text-xs text-[var(--muted)] tabular-nums">
                    {settings?.focusedMin ?? 15}m + {settings?.openMin ?? 15}m
                  </span>
                </div>

                <Link
                  href="/intentions"
                  className="flex items-center justify-between py-3.5 gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[0.96rem] font-medium text-[var(--text)]">
                      4. Daily intention
                    </div>
                    {daily?.dailyIntentionText && (
                      <div className="text-xs text-[var(--muted)] italic truncate mt-0.5">
                        “{daily.dailyIntentionText}”
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-[var(--accent)] inline-flex items-center gap-0.5 shrink-0">
                    Manage <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              </div>

              <Link href="/practice" className="btn-primary">
                {hasDraftPractice
                  ? "Resume today's practice"
                  : daily?.practicedToday
                    ? "Begin another sitting"
                    : "Begin today's practice"}
              </Link>
            </section>

            {/* Saint of the Day */}
            {readings?.saint && (
              <section className="anchor-card space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--accent)]">
                    Saint of the day
                  </span>
                  <VoicePlayer
                    text={`${readings.saint.title}. ${readings.saint.summary}`}
                    cacheKeyPrefix="saint_bio"
                    label="Read bio"
                    compact
                    preferredVoice={settings?.ttsVoice}
                    preferredSpeed={settings?.ttsSpeed}
                    preloadedAudioUrl={readings.ttsUrls?.["saint_bio"] || null}
                  />
                </div>
                <h3 className="font-serif-book text-xl font-medium">
                  {readings.saint.title}
                </h3>
                <p className="font-serif-book text-[0.98rem] leading-[1.72] text-[var(--muted)]">
                  {readings.saint.summary}
                </p>
              </section>
            )}

            {/* Standalone Journal & Evening Review */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="surface-card flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-serif-book text-xl font-medium">
                    Reflection journal
                  </h3>
                  <p className="text-sm text-[var(--muted)] mt-1">
                    Write or revisit today&apos;s thoughts anytime outside your sitting.
                  </p>
                </div>
                <Link href="/reflection" className="btn-secondary w-full justify-center">
                  Open journal
                </Link>
              </section>

              <section className="surface-card flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif-book text-xl font-medium">
                      Evening review
                    </h3>
                    {daily?.todayReview && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
                        <Check className="w-3.5 h-3.5" />
                        {daily.todayReview.outcome}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[var(--muted)] mt-1">
                    Notice gently how your daily intention unfolded today.
                  </p>
                </div>
                <Link href="/review" className="btn-secondary w-full justify-center">
                  {daily?.todayReview ? "Update review" : "Complete review"}
                </Link>
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
