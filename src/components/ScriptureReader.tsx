"use client";

import React, { useEffect, useState } from "react";
import {
  Bookmark,
  ExternalLink,
  Loader2,
  Sparkles,
  X,
  RefreshCw,
} from "lucide-react";
import {
  parseReadingBlocks,
  parseSimpleMarkdown,
} from "@/lib/text-formatter";
import { VoicePlayer } from "./VoicePlayer";
import type {
  DailyReadingsResponse,
  PocketAnchor,
  ReadingItem,
} from "@/lib/types";

export function ScriptureReader({
  data,
  loading,
  error,
  onRetryReadings,
  pocketAnchor,
  onSavePocketAnchor,
  onActiveReadingChange,
  preferredVoice,
  preferredSpeed,
}: {
  data: DailyReadingsResponse | null;
  loading: boolean;
  error: string | null;
  onRetryReadings: () => void;
  pocketAnchor: PocketAnchor | null;
  onSavePocketAnchor: (anchor: PocketAnchor | null) => Promise<void>;
  onActiveReadingChange?: (readingId: string) => void;
  preferredVoice?: string;
  preferredSpeed?: number;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [exegesisMap, setExegesisMap] = useState<Record<string, string>>({});
  const [exegesisLoading, setExegesisLoading] = useState<string | null>(null);
  const [exegesisError, setExegesisError] = useState<Record<string, string>>({});
  const [openExegesisIds, setOpenExegesisIds] = useState<Record<string, boolean>>({});

  const [anchorDraft, setAnchorDraft] = useState(pocketAnchor?.text || "");
  const [savingAnchor, setSavingAnchor] = useState(false);

  const currentId = data?.readings?.[activeIdx]?.id ?? data?.readings?.[0]?.id;
  useEffect(() => {
    if (currentId && onActiveReadingChange) {
      onActiveReadingChange(currentId);
    }
  }, [currentId, onActiveReadingChange]);

  if (loading && !data) {
    return (
      <div className="py-12 text-center text-[var(--muted)] flex flex-col items-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
        <p className="text-sm">Opening today&apos;s Southern Africa readings...</p>
      </div>
    );
  }

  if (error || !data || data.readings.length === 0) {
    return (
      <div className="surface-card text-center space-y-4">
        <p className="text-sm text-[var(--danger)]">
          {error || "Today's readings could not be loaded."}
        </p>
        <p className="text-xs text-[var(--muted)]">
          OneDay never silently substitutes old readings. Check your connection and try again, or open Universalis directly.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button onClick={onRetryReadings} className="btn-secondary">
            <RefreshCw className="w-4 h-4" />
            Try again
          </button>
          <a
            href="https://universalis.com/africa.safrica/mass.htm"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-quiet text-[var(--accent)]"
          >
            Universalis <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  const current: ReadingItem = data.readings[activeIdx] || data.readings[0];
  const blocks = parseReadingBlocks(
    current.content,
    current.title,
    Boolean(current.isPatristic)
  );
  const cachedExegesis =
    exegesisMap[current.id] ?? data.exegeses?.[current.id] ?? null;
  const isContextOpen = Boolean(openExegesisIds[current.id]);

  const handleFetchExegesis = async (regenerate = false) => {
    setExegesisLoading(current.id);
    setExegesisError((prev) => ({ ...prev, [current.id]: "" }));
    try {
      const res = await fetch("/api/exegesis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          readingId: current.id,
          readingTitle: current.title,
          readingText: current.content,
          dateKey: data.dateKey,
          regenerate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.exegesis) {
        throw new Error(json.error || "Unable to generate commentary.");
      }
      setExegesisMap((prev) => ({ ...prev, [current.id]: json.exegesis }));
      setOpenExegesisIds((prev) => ({ ...prev, [current.id]: true }));
    } catch (err) {
      setExegesisError((prev) => ({
        ...prev,
        [current.id]:
          err instanceof Error ? err.message : "Could not generate commentary.",
      }));
    } finally {
      setExegesisLoading(null);
    }
  };

  const handleToggleContext = () => {
    if (isContextOpen) {
      setOpenExegesisIds((prev) => ({ ...prev, [current.id]: false }));
      return;
    }
    if (cachedExegesis) {
      // Preloaded in DB — opens instantaneously (0ms)
      setOpenExegesisIds((prev) => ({ ...prev, [current.id]: true }));
      return;
    }
    handleFetchExegesis(false);
  };

  const handleCaptureSelection = () => {
    const selected = window.getSelection()?.toString().trim();
    if (selected && selected.length <= 240) {
      setAnchorDraft(selected);
    }
  };

  const handleSaveAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = anchorDraft.trim();
    if (!trimmed) return;
    setSavingAnchor(true);
    try {
      await onSavePocketAnchor({
        text: trimmed,
        source: current.citation || current.title,
        date: data.dateKey,
      });
    } finally {
      setSavingAnchor(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Liturgical Day Meta */}
      {(data.liturgicalTitle || data.liturgicalMeta) && (
        <div className="text-xs text-[var(--muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
          {data.liturgicalTitle && (
            <span className="text-[var(--text)] font-medium">
              {data.liturgicalTitle}
            </span>
          )}
          {data.liturgicalMeta && <span>{data.liturgicalMeta}</span>}
        </div>
      )}

      {/* Reading Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {data.readings.map((r, i) => {
          const active = i === activeIdx;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveIdx(i)}
              className={`px-3.5 py-2 rounded-full text-sm whitespace-nowrap transition-colors border cursor-pointer ${
                active
                  ? "bg-[var(--text)] text-[var(--bg)] border-[var(--text)] font-medium"
                  : r.isPatristic
                    ? "border-[var(--accent)]/50 text-[var(--accent)] bg-[var(--accent-dim)]"
                    : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] bg-transparent"
              }`}
            >
              {r.title}
            </button>
          );
        })}
      </div>

      {/* Audio & Source Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border)]">
        <VoicePlayer
          text={current.content}
          cacheKeyPrefix={current.id}
          readingTitle={current.title}
          isPatristic={current.isPatristic}
          label="Read aloud"
          preferredVoice={preferredVoice}
          preferredSpeed={preferredSpeed}
          preloadedAudioUrl={data.ttsUrls?.[current.id] || null}
        />

        <a
          href={
            current.sourceUrl ||
            (current.isPatristic
              ? "https://universalis.com/africa.safrica/readings.htm"
              : "https://universalis.com/africa.safrica/mass.htm")
          }
          target="_blank"
          rel="noopener noreferrer"
          className="btn-quiet text-xs"
        >
          <span>{current.isPatristic ? "Office of Readings" : "Universalis"}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Reading Body */}
      <article onMouseUp={handleCaptureSelection} onTouchEnd={handleCaptureSelection}>
        <h2 className="font-serif-book text-2xl font-medium mb-3">
          {current.title}
        </h2>
        <div className="reading-body space-y-4 select-text">
          {blocks.map((b, i) => {
            if (b.type === "citation") {
              return (
                <div key={i} className="reading-citation">
                  {b.text}
                </div>
              );
            }
            if (b.type === "theme") {
              return (
                <div key={i} className="reading-theme">
                  {b.text}
                </div>
              );
            }
            if (b.type === "refrain") {
              return (
                <div key={i} className="psalm-refrain">
                  <span className="psalm-refrain-symbol">℟.</span>
                  <span>{b.text}</span>
                </div>
              );
            }
            if (b.type === "conclusion") {
              return (
                <div key={i} className="reading-conclusion">
                  <div>{b.text}</div>
                  {b.response && (
                    <div className="reading-conclusion-response">
                      ℟. {b.response}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <p key={i} className="whitespace-pre-line">
                {b.text}
              </p>
            );
          })}
        </div>
      </article>

      {/* Pocket Anchor Capture (Ruminatio) */}
      <form
        onSubmit={handleSaveAnchor}
        className="rounded-2xl bg-[var(--surface-soft)] border border-[var(--border)] p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
            <Bookmark className="w-3.5 h-3.5" />
            <span>Pocket Anchor (Ruminatio)</span>
          </div>
          {pocketAnchor?.text && (
            <button
              type="button"
              onClick={() => {
                setAnchorDraft("");
                onSavePocketAnchor(null);
              }}
              className="btn-quiet text-xs py-1 px-2 text-[var(--muted)] hover:text-[var(--danger)]"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
        <p className="text-xs text-[var(--muted)]">
          Highlight a line above or type one phrase to carry with you today. Syncs straight to your phone.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            className="input-field flex-1 text-sm"
            placeholder="e.g. My soul proclaims the greatness of the Lord"
            value={anchorDraft}
            onChange={(e) => setAnchorDraft(e.target.value)}
          />
          <button
            type="submit"
            disabled={savingAnchor || !anchorDraft.trim()}
            className="btn-secondary whitespace-nowrap"
          >
            {savingAnchor
              ? "Saving..."
              : pocketAnchor?.text === anchorDraft.trim() && anchorDraft.trim()
                ? "Pinned"
                : "Pin anchor"}
          </button>
        </div>
      </form>

      {/* Quiet Toggle: Explore Context (instant when preloaded in DB) */}
      <div className="pt-1">
        <button
          type="button"
          onClick={handleToggleContext}
          disabled={exegesisLoading === current.id}
          className="btn-secondary w-full justify-center"
        >
          {exegesisLoading === current.id ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
          ) : (
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
          )}
          <span>
            {exegesisLoading === current.id
              ? "Preparing context..."
              : isContextOpen
                ? "Hide context"
                : "Explore context"}
          </span>
          {!isContextOpen && cachedExegesis && exegesisLoading !== current.id && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] ml-0.5"
              title="Preloaded and ready"
            />
          )}
        </button>
      </div>

      {/* AI Exegesis Commentary */}
      {exegesisError[current.id] && (
        <div className="text-sm text-[var(--danger)] flex items-center justify-between gap-2">
          <span>{exegesisError[current.id]}</span>
          <button
            type="button"
            onClick={() => handleFetchExegesis(true)}
            className="btn-quiet text-[var(--accent)]"
          >
            Retry
          </button>
        </div>
      )}
      {isContextOpen && cachedExegesis && (
        <div className="rounded-2xl border border-[var(--border)] border-l-2 border-l-[var(--accent)] bg-[var(--surface-soft)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--accent)]">
              Context &amp; commentary — {current.title}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleFetchExegesis(true)}
                disabled={exegesisLoading === current.id}
                className="btn-quiet text-xs py-0.5 px-2"
              >
                Refresh
              </button>
              <VoicePlayer
                text={cachedExegesis}
                cacheKeyPrefix={`exegesis_${current.id}`}
                label="Listen"
                compact
                preferredVoice={preferredVoice}
                preferredSpeed={preferredSpeed}
                preloadedAudioUrl={data.ttsUrls?.[`exegesis_${current.id}`] || null}
              />
            </div>
          </div>
          <div className="font-serif-book text-[1.03rem] leading-[1.78] text-[var(--text)] space-y-3">
            {parseSimpleMarkdown(cachedExegesis).map((b, i) => {
              if (b.type === "heading") {
                return (
                  <h4 key={i} className="font-semibold text-[var(--accent)] pt-1">
                    {b.text}
                  </h4>
                );
              }
              if (b.type === "list") {
                return (
                  <ul key={i} className="list-disc pl-5 space-y-1.5">
                    {(b.items || []).map((it, j) => (
                      <li key={j}>{it}</li>
                    ))}
                  </ul>
                );
              }
              return <p key={i}>{b.text}</p>;
            })}
          </div>
        </div>
      )}

      {/* Sunday ONLY: Bishop Barron Weekly Homily */}
      {data.isSunday && (
        <div className="anchor-card space-y-2.5">
          <div className="text-xs font-medium text-[var(--accent)]">
            Sunday homily • Bishop Barron
          </div>
          <p className="text-sm text-[var(--muted)]">
            Listen to this Sunday&apos;s reflection and commentary from Word on Fire.
          </p>
          <a
            href="https://www.youtube.com/@BishopBarron/videos"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary w-full sm:w-auto"
          >
            Open Bishop Barron&apos;s homily
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      )}
    </div>
  );
}
