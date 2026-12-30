"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Square, Volume2, Loader2 } from "lucide-react";
import { sanitizeForSpeech } from "@/lib/text-formatter";

const SPEEDS = [0.85, 0.95, 1.0, 1.1];
const TTS_FETCH_TIMEOUT_MS = 28000;

function pickBestEnglishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const english = voices.filter((v) => /^en(-|_)/i.test(v.lang));
  if (!english.length) return null;

  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (/natural|neural|online/i.test(v.name)) s += 50;
    if (/google/i.test(v.name)) s += 25;
    if (/microsoft/i.test(v.name)) s += 15;
    if (/en[-_]za/i.test(v.lang)) s += 20;
    else if (/en[-_]gb/i.test(v.lang)) s += 16;
    else if (/en[-_]us/i.test(v.lang)) s += 10;
    if (!v.localService) s += 5;
    return s;
  };

  return [...english].sort((a, b) => score(b) - score(a))[0] || null;
}

export function VoicePlayer({
  text,
  cacheKeyPrefix,
  readingTitle = "",
  isPatristic = false,
  label = "Read aloud",
  compact = false,
  preferredVoice,
  preferredSpeed = 0.95,
  preloadedAudioUrl = null,
  permanent = false,
  allowLiveFetch = false,
}: {
  text: string;
  cacheKeyPrefix: string;
  readingTitle?: string;
  isPatristic?: boolean;
  label?: string;
  compact?: boolean;
  preferredVoice?: string;
  preferredSpeed?: number;
  preloadedAudioUrl?: string | null;
  permanent?: boolean;
  allowLiveFetch?: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "playing" | "paused" | "fallback"
  >("idle");
  const [audioUrl, setAudioUrl] = useState<string | null>(
    preloadedAudioUrl || null
  );
  const [speed, setSpeed] = useState<number>(preferredSpeed);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  useEffect(() => {
    setSpeed(preferredSpeed);
  }, [preferredSpeed]);

  useEffect(() => {
    // Stop and reset whenever text or cache key changes (e.g., switching reading tabs)
    stopAll();
    setAudioUrl(preloadedAudioUrl || null);
    setErrorNote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKeyPrefix, text]);

  // If a preloaded URL arrives later (e.g. after background preload completes)
  // adopt it without stopping active playback.
  useEffect(() => {
    if (preloadedAudioUrl && !audioUrl) {
      setAudioUrl(preloadedAudioUrl);
    }
  }, [preloadedAudioUrl, audioUrl]);

  useEffect(() => {
    return () => {
      stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopAll = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStatus("idle");
  };

  const playBrowserFallback = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = sanitizeForSpeech(text, readingTitle, isPatristic);
    const utt = new SpeechSynthesisUtterance(cleaned);
    const bestVoice = pickBestEnglishVoice();
    if (bestVoice) {
      utt.voice = bestVoice;
      utt.lang = bestVoice.lang;
    }
    utt.rate = Math.max(0.75, Math.min(1.15, speed * 0.92));
    utt.onend = () => setStatus("idle");
    utt.onerror = () => setStatus("idle");
    setStatus("fallback");
    window.speechSynthesis.speak(utt);
  };

  const playFromUrl = async (url: string) => {
    const audio = new Audio(url);
    audio.playbackRate = speed;
    audio.onended = () => setStatus("idle");
    audio.onerror = () => {
      setErrorNote("Cached voice could not play — using device voice.");
      playBrowserFallback();
    };
    audioRef.current = audio;
    await audio.play();
    setStatus("playing");
  };

  const handlePlayToggle = async () => {
    if (status === "loading") return;

    if (status === "playing" && audioRef.current) {
      audioRef.current.pause();
      setStatus("paused");
      return;
    }

    if (status === "paused" && audioRef.current) {
      audioRef.current.playbackRate = speed;
      await audioRef.current.play().catch(() => {});
      setStatus("playing");
      return;
    }

    if (status === "fallback") {
      stopAll();
      return;
    }

    // Instant 0ms playback when preloaded signed URL is already available
    if (audioUrl) {
      setErrorNote(null);
      try {
        if (audioRef.current && audioRef.current.src === audioUrl) {
          audioRef.current.playbackRate = speed;
          await audioRef.current.play();
          setStatus("playing");
        } else {
          await playFromUrl(audioUrl);
        }
        return;
      } catch {
        if (!allowLiveFetch) {
          setErrorNote("Cached voice could not play — using device voice.");
          playBrowserFallback();
          return;
        }
        // Fall through to fresh fetch/fallback if signed URL expired
      }
    }

    if (!allowLiveFetch) {
      setErrorNote("Natural voice not ready — using device voice.");
      playBrowserFallback();
      return;
    }

    setStatus("loading");
    setErrorNote(null);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          text,
          cacheKeyPrefix,
          readingTitle,
          isPatristic,
          voiceName: preferredVoice,
          ...(permanent ? { permanent: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || "Natural voice unavailable");
      }
      setAudioUrl(data.audioUrl);
      await playFromUrl(data.audioUrl);
    } catch {
      setErrorNote("Natural voice unavailable right now — using device voice.");
      playBrowserFallback();
    } finally {
      clearTimeout(timer);
    }
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  return (
    <div className="inline-flex flex-col gap-1">
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={handlePlayToggle}
          className={
            compact ? "btn-quiet text-[var(--accent)] text-xs" : "btn-secondary text-sm"
          }
          disabled={status === "loading"}
        >
          {status === "loading" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : status === "playing" ? (
            <Pause className="w-4 h-4" />
          ) : status === "paused" ? (
            <Play className="w-4 h-4" />
          ) : status === "fallback" ? (
            <Square className="w-3.5 h-3.5" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
          <span>
            {status === "loading"
              ? "Preparing voice..."
              : status === "playing"
                ? "Pause"
                : status === "paused"
                  ? "Resume"
                  : status === "fallback"
                    ? "Stop voice"
                    : label}
          </span>
        </button>

        {(status === "playing" || status === "paused") && (
          <>
            <button
              type="button"
              onClick={cycleSpeed}
              className="btn-quiet text-xs tabular-nums"
              title="Playback speed"
            >
              {speed.toFixed(2).replace(/0$/, "")}x
            </button>
            <button
              type="button"
              onClick={stopAll}
              className="btn-quiet text-xs"
              aria-label="Stop playback"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
      {errorNote && (
        <span className="text-[11px] text-[var(--muted)]">{errorNote}</span>
      )}
    </div>
  );
}
