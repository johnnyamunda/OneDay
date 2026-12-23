"use client";

import React, { useMemo, useState } from "react";
import { Check, Compass, Loader2, X } from "lucide-react";
import type { EntryAngles, ReadingItem, ReflectionEntry } from "@/lib/types";

export function ReflectionForm({
  reflection,
  onChange,
  onClearCue,
  readings,
  dateKey,
  preloadedAngles,
  initialReadingId,
}: {
  reflection: ReflectionEntry;
  onChange: (patch: Partial<ReflectionEntry>) => void;
  onClearCue?: () => void;
  readings?: ReadingItem[];
  dateKey?: string;
  preloadedAngles?: Record<string, EntryAngles>;
  initialReadingId?: string | null;
}) {
  const [anglesOpen, setAnglesOpen] = useState(false);
  const [anglesMap, setAnglesMap] = useState<Record<string, EntryAngles>>({});
  const [anglesLoading, setAnglesLoading] = useState<string | null>(null);
  const [anglesError, setAnglesError] = useState<Record<string, string>>({});

  const defaultReadingId = useMemo(() => {
    if (!readings || readings.length === 0) return null;
    if (initialReadingId && readings.some((r) => r.id === initialReadingId)) {
      return initialReadingId;
    }
    const gospel = readings.find((r) => r.id === "gospel");
    return gospel ? gospel.id : readings[0].id;
  }, [readings, initialReadingId]);

  const [selectedReadingId, setSelectedReadingId] = useState<string | null>(null);

  const activeReadingId =
    selectedReadingId && readings?.some((r) => r.id === selectedReadingId)
      ? selectedReadingId
      : defaultReadingId;

  const activeReading =
    readings?.find((r) => r.id === activeReadingId) || null;

  const activeAngles = activeReading
    ? anglesMap[activeReading.id] ?? preloadedAngles?.[activeReading.id] ?? null
    : null;

  const fetchAngles = async (reading: ReadingItem, regenerate = false) => {
    setAnglesLoading(reading.id);
    setAnglesError((prev) => ({ ...prev, [reading.id]: "" }));
    try {
      const res = await fetch("/api/entry-angles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          readingId: reading.id,
          readingTitle: reading.title,
          readingText: reading.content,
          dateKey: dateKey || reflection.practiceDate,
          regenerate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.entryAngles) {
        throw new Error(json.error || "Unable to fetch entry angles.");
      }
      setAnglesMap((prev) => ({ ...prev, [reading.id]: json.entryAngles }));
    } catch (err) {
      setAnglesError((prev) => ({
        ...prev,
        [reading.id]:
          err instanceof Error ? err.message : "Could not load entry angles.",
      }));
    } finally {
      setAnglesLoading(null);
    }
  };

  const handleToggleAngles = () => {
    if (anglesOpen) {
      setAnglesOpen(false);
      return;
    }
    setAnglesOpen(true);
    if (activeReading && !activeAngles) {
      fetchAngles(activeReading, false);
    }
  };

  const handleSelectReadingTab = (reading: ReadingItem) => {
    setSelectedReadingId(reading.id);
    const hasAngles = Boolean(
      anglesMap[reading.id] ?? preloadedAngles?.[reading.id]
    );
    if (!hasAngles) {
      fetchAngles(reading, false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Quiet "Not landing today?" helper moved here to Reflection */}
      {readings && readings.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleToggleAngles}
            className="btn-secondary w-full justify-center"
          >
            <Compass className="w-4 h-4 text-[var(--accent)]" />
            <span>
              {anglesOpen ? "Hide entry angles" : "Not landing today?"}
            </span>
            {!anglesOpen && activeAngles && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] ml-0.5"
                title="Preloaded and ready"
              />
            )}
          </button>

          {anglesOpen && activeReading && (
            <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-dim)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--accent)]">
                  Three quiet ways into this passage
                </span>
                <button
                  type="button"
                  onClick={() => fetchAngles(activeReading, true)}
                  disabled={anglesLoading === activeReading.id}
                  className="btn-quiet text-xs py-0.5 px-2"
                >
                  Refresh
                </button>
              </div>

              {readings.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {readings.map((r) => {
                    const isActive = r.id === activeReading.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleSelectReadingTab(r)}
                        className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors border cursor-pointer ${
                          isActive
                            ? "bg-[var(--text)] text-[var(--bg)] border-[var(--text)] font-medium"
                            : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] bg-[var(--card)]"
                        }`}
                      >
                        {r.title}
                      </button>
                    );
                  })}
                </div>
              )}

              {anglesLoading === activeReading.id && !activeAngles && (
                <div className="py-5 flex items-center justify-center gap-2 text-xs text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  <span>Finding quiet entry angles...</span>
                </div>
              )}

              {anglesError[activeReading.id] && (
                <p className="text-xs text-[var(--danger)]">
                  {anglesError[activeReading.id]}
                </p>
              )}

              {activeAngles && (
                <div className="space-y-3">
                  {[
                    {
                      label: "One phrase to sit with",
                      cue: activeAngles.phraseToSitWith.phrase,
                      body: `“${activeAngles.phraseToSitWith.phrase}” — ${activeAngles.phraseToSitWith.note}`,
                    },
                    {
                      label: "The human tension in the text",
                      cue: activeAngles.humanTension,
                      body: activeAngles.humanTension,
                    },
                    {
                      label: "A grounded question for today",
                      cue: activeAngles.groundedQuestion,
                      body: activeAngles.groundedQuestion,
                    },
                  ].map((item) => {
                    const isPinned = reflection.selectedAngleCue === item.cue;
                    return (
                      <div
                        key={item.label}
                        className="rounded-xl bg-[var(--card)] border border-[var(--border)] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[var(--muted)] font-medium">
                            {item.label}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onChange({ selectedAngleCue: item.cue })
                            }
                            className="btn-quiet text-xs py-0.5 px-2 text-[var(--accent)]"
                          >
                            {isPinned ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Pinned
                              </>
                            ) : (
                              "Pin to journal"
                            )}
                          </button>
                        </div>
                        <p className="font-serif-book text-[1rem] leading-relaxed text-[var(--text)]">
                          {item.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {reflection.selectedAngleCue && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-dim)] px-4 py-3 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-[var(--accent)] mb-1">
              Quiet cue to hold while writing
            </div>
            <p className="font-serif-book italic text-[1rem] leading-relaxed text-[var(--text)]">
              “{reflection.selectedAngleCue}”
            </p>
          </div>
          {onClearCue && (
            <button
              type="button"
              onClick={onClearCue}
              className="btn-quiet p-1"
              aria-label="Dismiss cue"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="refl-q1" className="block text-sm text-[var(--muted)]">
          1. What is the text actually saying?
        </label>
        <textarea
          id="refl-q1"
          className="input-field"
          placeholder="The literal message, context, or theme..."
          value={reflection.q1}
          onChange={(e) => onChange({ q1: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="refl-q2" className="block text-sm text-[var(--muted)]">
          2. What is this saying to me?
        </label>
        <textarea
          id="refl-q2"
          className="input-field"
          placeholder="Where this touches your life, state of mind, or relationships..."
          value={reflection.q2}
          onChange={(e) => onChange({ q2: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="refl-q3" className="block text-sm text-[var(--muted)]">
          3. How might I live this today?
        </label>
        <textarea
          id="refl-q3"
          className="input-field"
          placeholder="A concrete posture, patience, kindness, or surrender..."
          value={reflection.q3}
          onChange={(e) => onChange({ q3: e.target.value })}
        />
      </div>
    </div>
  );
}
