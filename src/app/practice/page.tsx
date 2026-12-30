"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ScriptureReader } from "@/components/ScriptureReader";
import { ReflectionForm } from "@/components/ReflectionForm";
import { IntentionList } from "@/components/IntentionList";
import { VoicePlayer } from "@/components/VoicePlayer";
import { bells, wakeLock } from "@/lib/audio";
import {
  computeElapsedMinutes,
  createPracticeSession,
  DEFAULT_PRACTICE_DURATIONS,
  endSessionEarly,
  formatClock,
  getNextStage,
  getPreviousStage,
  type ActivePracticeSession,
} from "@/lib/practice-machine";
import { getDateKeySAST } from "@/lib/sast";
import {
  DEFAULT_PRAYERS,
  type DailyReadingsResponse,
  type ExperienceRating,
  type IntentionItem,
  type PocketAnchor,
  type PracticeDurations,
  type ReflectionEntry,
  type UserProfileSettings,
} from "@/lib/types";

const DRAFT_STORAGE_KEY = "oneday_v2_active_session";

export default function PracticePage() {
  const router = useRouter();
  const [settings, setSettings] = useState<UserProfileSettings | null>(null);
  const [serenityAudioUrl, setSerenityAudioUrl] = useState<string | null>(null);
  const [readings, setReadings] = useState<DailyReadingsResponse | null>(null);
  const [readingsLoading, setReadingsLoading] = useState(true);
  const [readingsError, setReadingsError] = useState<string | null>(null);
  const [intentions, setIntentions] = useState<IntentionItem[]>([]);
  const [selectedIntentionId, setSelectedIntentionId] = useState<string | null>(null);
  const [selectedIntentionText, setSelectedIntentionText] = useState("");
  const [activeReadingId, setActiveReadingId] = useState<string | null>(null);
  const [pocketAnchor, setPocketAnchor] = useState<PocketAnchor | null>(null);
  const [reflection, setReflection] = useState<ReflectionEntry>({
    practiceDate: getDateKeySAST(),
    q1: "",
    q2: "",
    q3: "",
  });

  // Pre-practice setup form (defaults to 15 / 15 for Stage 3)
  const [setupDur, setSetupDur] = useState<PracticeDurations>(
    DEFAULT_PRACTICE_DURATIONS
  );
  const [saveAsDefaults, setSaveAsDefaults] = useState(false);

  // Active session & clocks
  const [session, setSession] = useState<ActivePracticeSession | null>(null);
  const [stageSeconds, setStageSeconds] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const targetEndRef = useRef<number>(0);
  const stageStartRef = useRef<number>(0);
  const reflSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadReadings = async (refresh = false) => {
    setReadingsLoading(true);
    setReadingsError(null);
    try {
      const res = await fetch(refresh ? "/api/readings?refresh=1" : "/api/readings");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load readings.");
      setReadings(json);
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
              if (fresh) setReadings(fresh);
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      setReadingsError(err instanceof Error ? err.message : "Could not load readings.");
    } finally {
      setReadingsLoading(false);
    }
  };

  useEffect(() => {
    loadReadings(false);
    Promise.all([
      fetch("/api/settings").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/daily-state").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/intentions").then((r) => (r.ok ? r.json() : null)),
    ]).then(([s, d, intRes]) => {
      if (s?.settings) {
        setSettings(s.settings);
        bells.enabled = s.settings.bellEnabled !== false;
        setSetupDur({
          scripture: s.settings.scriptureMin || 4,
          reflection: s.settings.reflectionMin || 2,
          prayer: s.settings.prayerMin || 3,
          jesus: s.settings.jesusPrayerMin || 1,
          focused: s.settings.focusedMin || 15,
          open: s.settings.openMin || 15,
        });
      }
      if (s?.serenityAudioUrl) setSerenityAudioUrl(s.serenityAudioUrl);
      if (d) {
        setPocketAnchor(d.pocketAnchor || null);
        setSelectedIntentionId(d.dailyIntentionId || null);
        setSelectedIntentionText(d.dailyIntentionText || "");
        if (d.todayReflection) setReflection(d.todayReflection);
      }
      if (intRes?.intentions) setIntentions(intRes.intentions);
    });

    // Recover interrupted 3 AM session if browser reloaded
    const draft = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (draft) {
      try {
        const parsed = JSON.parse(draft) as ActivePracticeSession;
        if (parsed.practiceDate === getDateKeySAST()) {
          setSession(parsed);
        } else {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        }
      } catch {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    }

    return () => {
      wakeLock.release();
    };
  }, []);

  // Persist active draft
  useEffect(() => {
    if (session) {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(session));
    }
  }, [session]);

  // Stage clock loop
  useEffect(() => {
    if (!session) return;
    const st = session.stage;
    setIsPaused(false);

    const isCountdown =
      st === "STAGE2_JESUS" || st === "STAGE3_FOCUSED" || st === "STAGE3_OPEN";
    const isCountUp =
      st === "STAGE1_SCRIPTURE" ||
      st === "STAGE1_REFLECTION" ||
      st === "STAGE2_SERENITY" ||
      st === "STAGE2_PERSONAL";

    if (!isCountdown && !isCountUp) return;

    if (st === "STAGE3_FOCUSED" || st === "STAGE3_OPEN") {
      bells.playGentleBell();
      wakeLock.request();
    }

    if (isCountdown) {
      const mins =
        st === "STAGE2_JESUS"
          ? session.durations.jesus
          : st === "STAGE3_FOCUSED"
            ? session.durations.focused
            : session.durations.open;
      const secs = Math.max(1, mins) * 60;
      targetEndRef.current = Date.now() + secs * 1000;
      setStageSeconds(secs);
    } else {
      stageStartRef.current = Date.now();
      setStageSeconds(0);
    }

    const id = setInterval(() => {
      setTotalSeconds(Math.floor((Date.now() - session.startTimestamp) / 1000));
      setIsPaused((paused) => {
        if (paused) return paused;
        if (isCountdown) {
          const left = Math.max(
            0,
            Math.ceil((targetEndRef.current - Date.now()) / 1000)
          );
          setStageSeconds(left);
          if (left <= 0) {
            clearInterval(id);
            if (st === "STAGE3_OPEN") {
              wakeLock.release();
              bells.playMeditationClosingBells();
            }
            setSession((prev) =>
              prev ? { ...prev, stage: getNextStage(prev.stage) } : prev
            );
          }
        } else {
          setStageSeconds(Math.floor((Date.now() - stageStartRef.current) / 1000));
        }
        return paused;
      });
    }, 500);

    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.stage]);

  const handleStartSitting = async () => {
    bells.init();
    await wakeLock.request();

    if (saveAsDefaults) {
      await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scriptureMin: setupDur.scripture,
          reflectionMin: setupDur.reflection,
          prayerMin: setupDur.prayer,
          jesusPrayerMin: setupDur.jesus,
          focusedMin: setupDur.focused,
          openMin: setupDur.open,
        }),
      }).catch(() => {});
    }

    const fresh = createPracticeSession(getDateKeySAST(), setupDur);
    setSession(fresh);
  };

  const handleReflectionChange = (patch: Partial<ReflectionEntry>) => {
    const next = { ...reflection, ...patch };
    setReflection(next);
    if (reflSaveTimer.current) clearTimeout(reflSaveTimer.current);
    reflSaveTimer.current = setTimeout(() => {
      fetch("/api/daily-state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey: session?.practiceDate || getDateKeySAST(),
          reflection: next,
        }),
      }).catch(() => {});
    }, 900);
  };

  const handleSavePocketAnchor = async (anchor: PocketAnchor | null) => {
    setPocketAnchor(anchor);
    await fetch("/api/daily-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dateKey: session?.practiceDate || getDateKeySAST(),
        pocketAnchor: anchor ? { text: anchor.text, source: anchor.source } : null,
      }),
    });
  };

  const handleTogglePause = () => {
    if (!isPaused) {
      setIsPaused(true);
    } else {
      targetEndRef.current = Date.now() + stageSeconds * 1000;
      setIsPaused(false);
    }
  };

  const handleAdjustTimer = (deltaSeconds: number) => {
    if (deltaSeconds < 0 && stageSeconds <= Math.abs(deltaSeconds) + 10) return;
    targetEndRef.current += deltaSeconds * 1000;
    setStageSeconds((prev) => Math.max(10, prev + deltaSeconds));
  };

  const handleSelectIntention = (item: IntentionItem) => {
    setSelectedIntentionId(item.id);
    setSelectedIntentionText(item.text);
  };

  const handleSealPractice = async () => {
    if (!session) return;
    setSealing(true);
    const totalMinutes = computeElapsedMinutes(session.startTimestamp);
    try {
      await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: session.sessionId,
          practiceDate: session.practiceDate,
          startedAt: session.startedAt,
          endedAt: new Date().toISOString(),
          durationMinutes: totalMinutes,
          status: session.endedEarly ? "interrupted" : "completed",
          experience: session.experience,
          experienceNote: session.experienceNote,
          selectedIntentionId,
          selectedIntentionText,
          pocketAnchorText: pocketAnchor?.text || null,
          pocketAnchorSource: pocketAnchor?.source || null,
          reflection,
        }),
      });
      wakeLock.release();
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      router.push("/");
    } finally {
      setSealing(false);
    }
  };

  const confirmEndEarly = () => {
    setConfirmExitOpen(false);
    wakeLock.release();
    setSession((prev) => (prev ? endSessionEarly(prev) : null));
  };

  // Fullscreen distraction-free Stage 3 overlay
  if (
    session &&
    (session.stage === "STAGE3_FOCUSED" || session.stage === "STAGE3_OPEN")
  ) {
    const isFocused = session.stage === "STAGE3_FOCUSED";
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-12 text-center select-none"
        style={{
          background: "var(--timer-bg)",
          color: "var(--timer-text)",
          paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="space-y-1.5 mt-4">
          <div className="font-serif-book text-lg tracking-widest text-[#7d776e]">
            {isFocused ? "Stage 3.1" : "Stage 3.2"}
          </div>
          <div className="text-base text-[#c6a477]">
            {isFocused ? "Focused Attention" : "Open Awareness"}
          </div>
        </div>

        <div className="tabular-nums font-extralight text-[5.2rem] sm:text-[7rem] tracking-tight leading-none">
          {formatClock(stageSeconds)}
        </div>

        <div className="w-full max-w-sm space-y-3">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleTogglePause}
              className="py-3.5 rounded-full bg-white/10 border border-white/15 text-sm cursor-pointer hover:bg-white/15"
            >
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={() => handleAdjustTimer(-120)}
              className="py-3.5 rounded-full bg-white/10 border border-white/15 text-sm cursor-pointer hover:bg-white/15"
            >
              -2m
            </button>
            <button
              type="button"
              onClick={() => handleAdjustTimer(120)}
              className="py-3.5 rounded-full bg-white/10 border border-white/15 text-sm cursor-pointer hover:bg-white/15"
            >
              +2m
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isFocused) {
                  wakeLock.release();
                  bells.playMeditationClosingBells();
                }
                setSession((prev) =>
                  prev ? { ...prev, stage: getNextStage(prev.stage) } : prev
                );
              }}
              className="py-3.5 rounded-full bg-white/10 border border-white/15 text-sm cursor-pointer hover:bg-white/15"
            >
              Next
            </button>
          </div>
          <button
            type="button"
            onClick={() => setConfirmExitOpen(true)}
            className="w-full py-3.5 rounded-full bg-[#efeae2] text-[#11100f] text-sm font-medium cursor-pointer"
          >
            End meditation early
          </button>
        </div>

        {confirmExitOpen && (
          <div className="fixed inset-0 z-60 bg-black/75 flex items-center justify-center p-5">
            <div className="surface-card max-w-sm w-full space-y-5 text-center">
              <p className="font-serif-book text-xl">
                End your morning meditation now?
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={confirmEndEarly}
                  className="btn-primary"
                >
                  End early
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(false)}
                  className="btn-secondary"
                >
                  Keep sitting
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Pre-practice Sitting Setup (Defaults: 15 min / 15 min)
  if (!session) {
    return (
      <AppShell>
        <section className="surface-card space-y-6">
          <div>
            <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
              Sitting setup
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              Adjust today&apos;s durations before entering stillness.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-[var(--muted)]">
                Scripture &amp; reflection (suggested min)
              </label>
              <input
                type="number"
                min={1}
                max={45}
                className="input-field tabular-nums"
                value={setupDur.scripture}
                onChange={(e) =>
                  setSetupDur((d) => ({
                    ...d,
                    scripture: parseInt(e.target.value, 10) || 4,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[var(--muted)]">
                Jesus Prayer transition (min)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                className="input-field tabular-nums"
                value={setupDur.jesus}
                onChange={(e) =>
                  setSetupDur((d) => ({
                    ...d,
                    jesus: parseInt(e.target.value, 10) || 1,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[var(--accent)] font-medium">
                Stage 3.1 Focused Attention (min)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                className="input-field tabular-nums"
                value={setupDur.focused}
                onChange={(e) =>
                  setSetupDur((d) => ({
                    ...d,
                    focused: parseInt(e.target.value, 10) || 15,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[var(--accent)] font-medium">
                Stage 3.2 Open Awareness (min)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                className="input-field tabular-nums"
                value={setupDur.open}
                onChange={(e) =>
                  setSetupDur((d) => ({
                    ...d,
                    open: parseInt(e.target.value, 10) || 15,
                  }))
                }
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-[var(--muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={saveAsDefaults}
              onChange={(e) => setSaveAsDefaults(e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4"
            />
            <span>Save these durations as my daily defaults</span>
          </label>

          <button
            type="button"
            onClick={handleStartSitting}
            className="btn-primary"
          >
            Enter practice
          </button>
        </section>
      </AppShell>
    );
  }

  const StageHeader = ({
    label,
    showBack = false,
    countdown = false,
  }: {
    label: string;
    showBack?: boolean;
    countdown?: boolean;
  }) => (
    <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border)] mb-5">
      <div className="flex items-center gap-2">
        {showBack && (
          <button
            type="button"
            onClick={() =>
              setSession((prev) =>
                prev ? { ...prev, stage: getPreviousStage(prev.stage) } : prev
              )
            }
            className="btn-quiet p-1"
            aria-label="Previous stage"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <span className="text-xs font-medium text-[var(--accent)] bg-[var(--accent-dim)] px-3 py-1 rounded-full">
          {label}
        </span>
      </div>
      <div className="text-xs tabular-nums text-[var(--muted)]">
        {countdown ? "⏳ " : ""}
        {formatClock(stageSeconds)} · Total {formatClock(totalSeconds)}
      </div>
      <button
        type="button"
        onClick={() => setConfirmExitOpen(true)}
        className="text-xs text-[var(--danger)] cursor-pointer"
      >
        Exit
      </button>
    </div>
  );

  const serenityText = settings?.serenityPrayer || DEFAULT_PRAYERS.serenity;
  const personalText = settings?.personalPrayer || DEFAULT_PRAYERS.personal;
  const jesusText = settings?.jesusPrayer || DEFAULT_PRAYERS.jesus;

  return (
    <AppShell hideNav>
      <div className="py-4 space-y-5">
        {session.stage === "STAGE1_SCRIPTURE" && (
          <section className="surface-card space-y-5">
            <StageHeader label="Stage 1 · Scripture" />
            <ScriptureReader
              data={readings}
              loading={readingsLoading}
              error={readingsError}
              onRetryReadings={() => loadReadings(true)}
              pocketAnchor={pocketAnchor}
              onSavePocketAnchor={handleSavePocketAnchor}
              onActiveReadingChange={setActiveReadingId}
              preferredVoice={settings?.ttsVoice}
              preferredSpeed={settings?.ttsSpeed}
            />
            <div className="pt-4 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() =>
                  setSession({ ...session, stage: "STAGE1_REFLECTION" })
                }
                className="btn-primary"
              >
                Continue to reflection
              </button>
            </div>
          </section>
        )}

        {session.stage === "STAGE1_REFLECTION" && (
          <section className="surface-card space-y-5">
            <StageHeader label="Stage 1 · Reflection" showBack />
            <div>
              <h2 className="font-serif-book text-2xl font-medium">
                Personal reflection
              </h2>
              <p className="text-sm text-[var(--muted)] mt-1">
                Contemplate the word in the stillness of your heart.
              </p>
            </div>
            <ReflectionForm
              reflection={reflection}
              onChange={handleReflectionChange}
              onClearCue={() =>
                handleReflectionChange({ selectedAngleCue: null })
              }
              readings={readings?.readings}
              dateKey={readings?.dateKey || session.practiceDate}
              preloadedAngles={readings?.entryAngles}
              initialReadingId={activeReadingId}
            />
            <button
              type="button"
              onClick={() =>
                setSession({ ...session, stage: "STAGE2_SERENITY" })
              }
              className="btn-primary"
            >
              Continue to prayer
            </button>
          </section>
        )}

        {session.stage === "STAGE2_SERENITY" && (
          <section className="surface-card space-y-6">
            <StageHeader label="Stage 2.1 · Serenity" showBack />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-serif-book text-2xl font-medium">
                The Serenity Prayer
              </h2>
              <VoicePlayer
                text={serenityText}
                cacheKeyPrefix="serenity_prayer"
                label="Listen"
                compact
                preferredVoice="Charon"
                preferredSpeed={settings?.ttsSpeed}
                preloadedAudioUrl={serenityAudioUrl}
                permanent
              />
            </div>
            <p className="font-serif-book text-lg sm:text-xl leading-[1.9] whitespace-pre-line text-[var(--text)]">
              {serenityText}
            </p>
            <button
              type="button"
              onClick={() =>
                setSession({ ...session, stage: "STAGE2_PERSONAL" })
              }
              className="btn-primary"
            >
              Continue to personal prayer
            </button>
          </section>
        )}

        {session.stage === "STAGE2_PERSONAL" && (
          <section className="surface-card space-y-5">
            <StageHeader label="Stage 2.2 · Personal prayer" showBack />
            <h2 className="font-serif-book text-2xl font-medium">
              Personal prayer &amp; petitions
            </h2>
            <p className="font-serif-book italic text-lg leading-relaxed text-[var(--muted)]">
              {personalText}
            </p>
            <div className="space-y-1.5">
              <label className="block text-xs text-[var(--muted)]">
                Quiet petitions &amp; thanksgivings (optional)
              </label>
              <textarea
                className="input-field"
                placeholder="Name those you hold in your heart, or rest in silence..."
                value={session.personalPrayerNotes}
                onChange={(e) =>
                  setSession({ ...session, personalPrayerNotes: e.target.value })
                }
              />
            </div>
            <button
              type="button"
              onClick={() => setSession({ ...session, stage: "STAGE2_JESUS" })}
              className="btn-primary"
            >
              Continue to Jesus Prayer
            </button>
          </section>
        )}

        {session.stage === "STAGE2_JESUS" && (
          <section className="surface-card text-center space-y-6 py-8">
            <StageHeader label="Stage 2.3 · Jesus Prayer" showBack countdown />
            <h2 className="font-serif-book text-2xl sm:text-3xl font-medium">
              The Jesus Prayer
            </h2>
            <p className="font-serif-book italic text-xl sm:text-2xl leading-relaxed text-[var(--accent)] max-w-md mx-auto">
              “{jesusText}”
            </p>
            <p className="text-sm text-[var(--muted)]">
              Settle your posture. Entering silent meditation in{" "}
              <span className="tabular-nums font-medium text-[var(--accent)]">
                {formatClock(stageSeconds)}
              </span>
              .
            </p>
            <button
              type="button"
              onClick={() =>
                setSession({ ...session, stage: "STAGE3_FOCUSED" })
              }
              className="btn-primary max-w-xs mx-auto"
            >
              Begin silent meditation now
            </button>
          </section>
        )}

        {session.stage === "STAGE4_INTENTION" && (
          <section className="surface-card space-y-5">
            <div>
              <h2 className="font-serif-book text-2xl font-medium">
                One intention for today
              </h2>
              <p className="text-sm text-[var(--muted)] mt-1">
                Choose the posture you will carry into your day. Grab the handle to reorder or tap the pencil to edit.
              </p>
            </div>
            <IntentionList
              items={intentions}
              selectedText={selectedIntentionText}
              onSelect={handleSelectIntention}
              onChangeItems={setIntentions}
              onAfterEditSelected={handleSelectIntention}
              addButtonLabel="Add"
            />
            <button
              type="button"
              onClick={() =>
                setSession({ ...session, stage: "STAGE5_SUMMARY" })
              }
              className="btn-primary"
            >
              Confirm intention &amp; observe sitting
            </button>
          </section>
        )}

        {session.stage === "STAGE5_SUMMARY" && (
          <section className="surface-card space-y-6 text-center py-8">
            <div className="w-12 h-12 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--accent)]">
              <Check className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="font-serif-book text-3xl font-medium">
                Peace be with you
              </h2>
              <p className="text-sm text-[var(--muted)]">
                {computeElapsedMinutes(session.startTimestamp)} minutes in quiet stillness.
              </p>
            </div>

            {pocketAnchor?.text && (
              <div className="anchor-card text-left">
                <div className="text-xs font-medium text-[var(--accent)] mb-1">
                  Pocket Anchor for today
                </div>
                <p className="font-serif-book text-lg text-[var(--text)]">
                  “{pocketAnchor.text}”
                </p>
              </div>
            )}

            <div className="space-y-3 text-left">
              <label className="block text-sm text-[var(--muted)]">
                How was your meditation experience?
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(["Peaceful", "Fine", "Struggle"] as ExperienceRating[]).map(
                  (rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() =>
                        setSession({ ...session, experience: rating })
                      }
                      className={`py-3 rounded-xl border text-sm font-medium cursor-pointer transition-colors ${
                        session.experience === rating
                          ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)]"
                          : "border-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {rating}
                    </button>
                  )
                )}
              </div>
              <input
                type="text"
                className="input-field text-sm"
                placeholder="Optional brief note on presence..."
                value={session.experienceNote}
                onChange={(e) =>
                  setSession({ ...session, experienceNote: e.target.value })
                }
              />
            </div>

            <button
              type="button"
              onClick={handleSealPractice}
              disabled={sealing}
              className="btn-primary"
            >
              {sealing ? "Sealing sitting..." : "Seal today's sitting"}
            </button>
          </section>
        )}
      </div>

      {confirmExitOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="surface-card max-w-sm w-full space-y-5 text-center">
            <p className="font-serif-book text-xl">
              End today&apos;s practice early?
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={confirmEndEarly}
                className="btn-primary"
              >
                End early
              </button>
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="btn-secondary"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
