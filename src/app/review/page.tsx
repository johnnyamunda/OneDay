"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { DailyState, ReviewOutcome } from "@/lib/types";

const OUTCOMES: ReviewOutcome[] = ["Well", "OK", "Poorly"];

export default function DailyReviewPage() {
  const [daily, setDaily] = useState<DailyState | null>(null);
  const [outcome, setOutcome] = useState<ReviewOutcome>("Well");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/daily-state")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DailyState | null) => {
        if (d) {
          setDaily(d);
          if (d.todayReview) {
            setOutcome(d.todayReview.outcome);
            setNote(d.todayReview.note || "");
          }
        }
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          practiceDate: daily?.dateKey,
          intentionId: daily?.dailyIntentionId || null,
          intentionText: daily?.dailyIntentionText || null,
          outcome,
          note,
        }),
      });
      if (res.ok) setSaved(true);
    } finally {
      setSaving(false);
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
        </div>

        <section className="surface-card space-y-6">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              Evening daily review
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              Close the day gently by noticing how your intention held up.
            </p>
          </div>

          {saved ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--success)]">
                <Check className="w-6 h-6" />
              </div>
              <p className="font-serif-book text-xl">
                Review recorded. Rest in peace tonight.
              </p>
              <Link href="/" className="btn-primary max-w-xs mx-auto">
                Return to Today
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              {daily?.pocketAnchor?.text && (
                <div className="rounded-xl bg-[var(--surface-soft)] border border-[var(--border)] p-4">
                  <div className="text-[11px] font-medium text-[var(--accent)] mb-1">
                    Today&apos;s Pocket Anchor
                  </div>
                  <p className="font-serif-book text-base text-[var(--text)]">
                    “{daily.pocketAnchor.text}”
                  </p>
                </div>
              )}

              <div className="anchor-card">
                <div className="text-xs font-medium text-[var(--accent)] mb-1.5">
                  Today&apos;s implementation intention
                </div>
                <p className="font-serif-book text-lg leading-relaxed text-[var(--text)]">
                  “{daily?.dailyIntentionText || "No intention recorded yet today."}”
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-sm text-[var(--muted)]">
                  How did it go?
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {OUTCOMES.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOutcome(val)}
                      className={`py-3.5 rounded-xl border text-sm font-medium cursor-pointer transition-colors ${
                        outcome === val
                          ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)]"
                          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="review-note" className="block text-sm text-[var(--muted)]">
                  Brief evening note (optional)
                </label>
                <textarea
                  id="review-note"
                  className="input-field"
                  placeholder="What helped or hindered your presence today?"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Recording review..." : "Record review"}
              </button>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
