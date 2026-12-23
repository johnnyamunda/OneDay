"use client";

import React, { useEffect, useState } from "react";
import {
  CalendarPlus,
  Download,
  Flame,
  Loader2,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { formatShortDate, getDateKeySAST } from "@/lib/sast";
import type { ExperienceRating, UnifiedStats } from "@/lib/types";

export default function HistoryPage() {
  const [stats, setStats] = useState<UnifiedStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"sittings" | "reflections">("sittings");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Backfill modal
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [bfDate, setBfDate] = useState(getDateKeySAST());
  const [bfMinutes, setBfMinutes] = useState(40);
  const [bfExp, setBfExp] = useState<ExperienceRating>("Fine");
  const [bfNote, setBfNote] = useState("");
  const [bfSaving, setBfSaving] = useState(false);

  // Hallow legacy baseline editor
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [legPractices, setLegPractices] = useState(1624);
  const [legMinutes, setLegMinutes] = useState(60000);
  const [legStreak, setLegStreak] = useState(1624);
  const [legLastDate, setLegLastDate] = useState("2026-10-08");

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/history");
      if (res.ok) {
        const json = (await res.json()) as UnifiedStats;
        setStats(json);
        setLegPractices(json.legacy.practices);
        setLegMinutes(json.legacy.minutes);
        setLegStreak(json.legacy.streak);
        setLegLastDate(json.legacy.lastDate);
        if (json.missingDatesSinceLast.length > 0) {
          setBfDate(json.missingDatesSinceLast[0]);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitBackfill = async (e: React.FormEvent) => {
    e.preventDefault();
    setBfSaving(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: `backfill_${bfDate}`,
          practiceDate: bfDate,
          durationMinutes: bfMinutes,
          status: "backfilled",
          experience: bfExp,
          experienceNote: bfNote || "Logged retroactively",
        }),
      });
      if (res.ok) {
        setBackfillOpen(false);
        setBfNote("");
        await load();
      }
    } finally {
      setBfSaving(false);
    }
  };

  const submitLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        legacyPractices: legPractices,
        legacyMinutes: legMinutes,
        legacyStreak: legStreak,
        legacyLastDate: legLastDate,
        legacyMinutesIsEstimate: true,
      }),
    });
    if (res.ok) {
      setLegacyOpen(false);
      await load();
    }
  };

  const handleDeleteSession = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/sessions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        await load();
      }
    } finally {
      setDeletingId(null);
    }
  };

  const filteredReflections = (stats?.reflections || []).filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.practiceDate.includes(q) ||
      r.q1.toLowerCase().includes(q) ||
      r.q2.toLowerCase().includes(q) ||
      r.q3.toLowerCase().includes(q)
    );
  });

  const weekDiff = stats ? stats.thisWeekMinutes - stats.lastWeekMinutes : 0;
  const monthDiff = stats ? stats.thisMonthMinutes - stats.lastMonthMinutes : 0;
  const totalHours = stats ? Math.floor(stats.totalMinutes / 60) : 0;

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              Practice history
            </h1>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              One continuous record across Hallow and OneDay.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBackfillOpen(true)}
              className="btn-secondary text-xs py-2 px-3"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Log missed day
            </button>
            <a
              href="/api/history/export"
              className="btn-quiet text-xs"
              title="Export CSV for Google Sheets / Excel"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </a>
          </div>
        </div>

        {loading || !stats ? (
          <div className="surface-card py-12 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            <span>Loading unified statistics...</span>
          </div>
        ) : (
          <>
            {/* Unified Trio: One Unbroken Streak, Days Still, Total Time */}
            <div className="grid grid-cols-3 gap-3">
              <div className="surface-card p-4 sm:p-5 text-center space-y-1">
                <div className="inline-flex items-center justify-center gap-1 font-serif-book text-2xl sm:text-4xl font-medium text-[var(--accent)] tabular-nums">
                  <Flame className="w-5 h-5 sm:w-6 sm:h-6" />
                  {stats.currentStreak.toLocaleString()}
                </div>
                <div className="text-[11px] sm:text-xs text-[var(--muted)]">
                  Unbroken streak
                </div>
              </div>
              <div className="surface-card p-4 sm:p-5 text-center space-y-1">
                <div className="font-serif-book text-2xl sm:text-4xl font-medium tabular-nums">
                  {stats.totalPractices.toLocaleString()}
                </div>
                <div className="text-[11px] sm:text-xs text-[var(--muted)]">
                  Days still
                </div>
              </div>
              <div className="surface-card p-4 sm:p-5 text-center space-y-1">
                <div className="font-serif-book text-2xl sm:text-4xl font-medium tabular-nums">
                  {stats.legacy.minutesIsEstimate ? "~" : ""}
                  {totalHours.toLocaleString()}h
                </div>
                <div className="text-[11px] sm:text-xs text-[var(--muted)]">
                  {stats.legacy.minutesIsEstimate ? "Est. total time" : "Total time"}
                </div>
              </div>
            </div>

            {/* Week & Month Comparisons */}
            <div className="grid grid-cols-2 gap-3">
              <div className="surface-card p-4 space-y-1">
                <div className="text-xs text-[var(--muted)]">This week vs last</div>
                <div className="text-lg font-medium tabular-nums">
                  {stats.thisWeekMinutes}m{" "}
                  <span className="text-xs text-[var(--accent)]">
                    ({weekDiff >= 0 ? "+" : ""}
                    {weekDiff}m)
                  </span>
                </div>
              </div>
              <div className="surface-card p-4 space-y-1">
                <div className="text-xs text-[var(--muted)]">This month vs last</div>
                <div className="text-lg font-medium tabular-nums">
                  {stats.thisMonthMinutes}m{" "}
                  <span className="text-xs text-[var(--accent)]">
                    ({monthDiff >= 0 ? "+" : ""}
                    {monthDiff}m)
                  </span>
                </div>
              </div>
            </div>

            {/* Unlogged Days Hint (e.g., Dec 8 – Dec 22) */}
            {stats.missingDatesSinceLast.length > 0 && (
              <div className="anchor-card flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-[var(--accent)]">
                    {stats.missingDatesSinceLast.length} unlogged{" "}
                    {stats.missingDatesSinceLast.length === 1 ? "day" : "days"} since last entry
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {formatShortDate(stats.missingDatesSinceLast[0])}
                    {stats.missingDatesSinceLast.length > 1
                      ? ` – ${formatShortDate(
                          stats.missingDatesSinceLast[
                            stats.missingDatesSinceLast.length - 1
                          ]
                        )}`
                      : ""}
                    . Backfill if you sat those mornings so your unbroken streak stays exact.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBackfillOpen(true)}
                  className="btn-secondary text-xs"
                >
                  Backfill
                </button>
              </div>
            )}

            {/* Meditation Balance & Anchor Outcomes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="surface-card p-4 space-y-2.5">
                <div className="text-xs text-[var(--muted)] font-medium">
                  Meditation observations
                </div>
                <div className="flex justify-between text-sm tabular-nums">
                  <span>
                    Peaceful{" "}
                    <strong className="text-[var(--success)]">
                      {stats.experienceCounts.Peaceful}
                    </strong>
                  </span>
                  <span>
                    Fine <strong>{stats.experienceCounts.Fine}</strong>
                  </span>
                  <span>
                    Struggle{" "}
                    <strong className="text-[var(--accent)]">
                      {stats.experienceCounts.Struggle}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="surface-card p-4 space-y-2.5">
                <div className="text-xs text-[var(--muted)] font-medium">
                  Evening anchor outcomes
                </div>
                <div className="flex justify-between text-sm tabular-nums">
                  <span>
                    Well{" "}
                    <strong className="text-[var(--success)]">
                      {stats.reviewOutcomeCounts.Well}
                    </strong>
                  </span>
                  <span>
                    OK <strong>{stats.reviewOutcomeCounts.OK}</strong>
                  </span>
                  <span>
                    Poorly{" "}
                    <strong className="text-[var(--danger)]">
                      {stats.reviewOutcomeCounts.Poorly}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Hallow Baseline Note */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span>
                Includes Hallow baseline: {stats.legacy.practices.toLocaleString()} sessions,{" "}
                {stats.legacy.streak.toLocaleString()}-day streak through{" "}
                {formatShortDate(stats.legacy.lastDate)} (~
                {stats.legacy.minutes.toLocaleString()} estimated min) +{" "}
                {stats.loggedPracticesCount} OneDay days ({stats.loggedMinutes.toLocaleString()} exact min).
              </span>
              <button
                type="button"
                onClick={() => setLegacyOpen(true)}
                className="btn-quiet py-0.5 px-2 text-xs text-[var(--accent)]"
              >
                Adjust
              </button>
            </div>

            {/* Archive Tabs */}
            <section className="surface-card space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTab("sittings")}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                      tab === "sittings"
                        ? "bg-[var(--text)] text-[var(--bg)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    Recent sittings
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("reflections")}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                      tab === "reflections"
                        ? "bg-[var(--text)] text-[var(--bg)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    Reflections ({stats.reflections.length})
                  </button>
                </div>
              </div>

              {tab === "sittings" ? (
                <div className="divide-y divide-[var(--border)]">
                  {stats.recentSessions.map((s) => (
                    <div
                      key={s.id}
                      className="py-3 flex items-start justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text)]">
                          {formatShortDate(s.practiceDate)}
                          {s.status === "backfilled" && (
                            <span className="ml-2 text-[11px] text-[var(--muted)] font-normal">
                              backfilled
                            </span>
                          )}
                          {s.status === "interrupted" && (
                            <span className="ml-2 text-[11px] text-[var(--muted)] font-normal">
                              interrupted
                            </span>
                          )}
                        </div>
                        {s.experienceNote && (
                          <p className="text-xs text-[var(--muted)] mt-0.5">
                            {s.experienceNote}
                          </p>
                        )}
                      </div>
                      <div className="flex items-start gap-2.5 shrink-0">
                        <div className="text-right">
                          <div className="tabular-nums text-[var(--accent)] font-medium">
                            {s.durationMinutes} min
                          </div>
                          {s.experience && (
                            <div className="text-[11px] text-[var(--muted)]">
                              {s.experience}
                            </div>
                          )}
                        </div>
                        {confirmDeleteId === s.id ? (
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(s.id)}
                              disabled={deletingId === s.id}
                              className="btn-quiet py-0.5 px-2 text-xs text-[var(--danger)]"
                            >
                              {deletingId === s.id ? "..." : "Delete"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={deletingId === s.id}
                              className="btn-quiet py-0.5 px-2 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            className="btn-quiet p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                            aria-label="Delete sitting"
                            title="Delete sitting"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      className="input-field pl-9 text-sm"
                      placeholder="Search past reflections..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {filteredReflections.map((r) => (
                      <article key={r.id || r.practiceDate} className="py-4 space-y-2">
                        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                          <span className="font-medium text-[var(--accent)]">
                            {formatShortDate(r.practiceDate)}
                          </span>
                          <span>{r.readingRef}</span>
                        </div>
                        {r.q1 && (
                          <p className="font-serif-book text-[0.98rem] text-[var(--text)]">
                            {r.q1}
                          </p>
                        )}
                        {r.q2 && (
                          <p className="font-serif-book italic text-[0.95rem] text-[var(--muted)]">
                            {r.q2}
                          </p>
                        )}
                        {r.q3 && (
                          <p className="text-xs text-[var(--text)] bg-[var(--surface-soft)] rounded-lg px-3 py-2">
                            Living it: {r.q3}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Backfill Missed Day Modal */}
      {backfillOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={submitBackfill}
            className="surface-card w-full max-w-md space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif-book text-xl font-medium">
                Log a missed day
              </h2>
              <button
                type="button"
                onClick={() => setBackfillOpen(false)}
                className="btn-quiet p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">Date</label>
                <input
                  type="date"
                  className="input-field text-sm"
                  value={bfDate}
                  onChange={(e) => setBfDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">
                  Minutes
                </label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  className="input-field text-sm tabular-nums"
                  value={bfMinutes}
                  onChange={(e) =>
                    setBfMinutes(parseInt(e.target.value, 10) || 40)
                  }
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Observation
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["Peaceful", "Fine", "Struggle"] as ExperienceRating[]).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setBfExp(r)}
                      className={`py-2.5 rounded-xl border text-xs font-medium cursor-pointer ${
                        bfExp === r
                          ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)]"
                          : "border-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {r}
                    </button>
                  )
                )}
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Note (optional)
              </label>
              <input
                type="text"
                className="input-field text-sm"
                value={bfNote}
                onChange={(e) => setBfNote(e.target.value)}
                placeholder="e.g. Practiced before Sheets stopped syncing"
              />
            </div>
            <button type="submit" disabled={bfSaving} className="btn-primary">
              {bfSaving ? "Saving..." : "Save sitting"}
            </button>
          </form>
        </div>
      )}

      {/* Adjust Hallow Baseline Modal */}
      {legacyOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={submitLegacy}
            className="surface-card w-full max-w-md space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif-book text-xl font-medium">
                Hallow carry-over baseline
              </h2>
              <button
                type="button"
                onClick={() => setLegacyOpen(false)}
                className="btn-quiet p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">
                  Sessions
                </label>
                <input
                  type="number"
                  className="input-field text-sm tabular-nums"
                  value={legPractices}
                  onChange={(e) => setLegPractices(parseInt(e.target.value, 10) || 0)}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">
                  Streak days
                </label>
                <input
                  type="number"
                  className="input-field text-sm tabular-nums"
                  value={legStreak}
                  onChange={(e) => setLegStreak(parseInt(e.target.value, 10) || 0)}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">
                  Est. minutes
                </label>
                <input
                  type="number"
                  className="input-field text-sm tabular-nums"
                  value={legMinutes}
                  onChange={(e) => setLegMinutes(parseInt(e.target.value, 10) || 0)}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[var(--muted)]">
                  Last date
                </label>
                <input
                  type="date"
                  className="input-field text-sm"
                  value={legLastDate}
                  onChange={(e) => setLegLastDate(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="btn-primary">
              Update baseline
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
