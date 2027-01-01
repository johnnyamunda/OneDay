"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NumberInput } from "@/components/NumberInput";
import { useTheme } from "@/components/ThemeProvider";
import { VoicePlayer } from "@/components/VoicePlayer";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_PRAYERS,
  GEMINI_VOICE_OPTIONS,
  type ThemeMode,
  type UserProfileSettings,
} from "@/lib/types";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const router = useRouter();
  const { setMode } = useTheme();
  const [settings, setSettings] = useState<UserProfileSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>("");
  const [preloading, setPreloading] = useState(false);
  const [preloadStatus, setPreloadStatus] = useState<string>("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.settings) setSettings(json.settings);
      });
  }, []);

  const updateField = <K extends keyof UserProfileSettings>(
    key: K,
    val: UserProfileSettings[K]
  ) => {
    setSettings((prev) => (prev ? { ...prev, [key]: val } : prev));
    setSavedNotice(false);
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (res.ok && json.settings) {
        setSettings(json.settings);
        setMode(json.settings.themeMode, false);
        setSavedNotice(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateToken = async () => {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerateWidgetToken: true }),
    });
    const json = await res.json();
    if (res.ok && json.settings) setSettings(json.settings);
  };

  const handleCopyToken = async () => {
    if (!settings?.widgetApiToken) return;
    await navigator.clipboard.writeText(settings.widgetApiToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  const handleEnablePush = async () => {
    setPushStatus("Requesting permission...");
    try {
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setPushStatus("VAPID push keys will be enabled during Vercel setup.");
        return;
      }
      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        setPushStatus("This browser does not support push notifications.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Notifications permission was declined.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          deviceLabel: navigator.userAgent.slice(0, 60),
          isNativeAndroid: false,
        }),
      });
      if (res.ok) {
        setPushStatus("Push nudges enabled on this device.");
      } else {
        setPushStatus("Could not register this device.");
      }
    } catch (err) {
      setPushStatus(
        err instanceof Error ? err.message : "Could not enable notifications."
      );
    }
  };

  const handlePreloadNow = async () => {
    setPreloading(true);
    const summaries: string[] = [];
    const formatResult = (r: {
      dateKey: string;
      readingsCount: number;
      exegesisReady: number;
      anglesReady: number;
      ttsReady: number;
      ttsRemaining?: number;
      ttsQuotaExhausted?: boolean;
    }) => {
      const parts = [
        `${r.dateKey}: ${r.readingsCount} readings, ${r.exegesisReady} context, ${r.anglesReady} angles, ${r.ttsReady} voices ready`,
      ];
      if (r.ttsRemaining && r.ttsRemaining > 0) {
        parts.push(`${r.ttsRemaining} queued`);
      }
      if (r.ttsQuotaExhausted) {
        parts.push("daily voice quota reached");
      }
      return parts.join(", ");
    };

    try {
      setPreloadStatus("Preparing today (readings, context, angles, voices)...");
      const todayRes = await fetch("/api/preload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "today" }),
      });
      const todayJson = await todayRes.json();
      if (!todayRes.ok) {
        setPreloadStatus(todayJson.error || "Today's preload did not finish.");
        return;
      }
      for (const r of todayJson.results || []) summaries.push(formatResult(r));

      setPreloadStatus(`${summaries.join(" · ")} — now preparing tomorrow...`);
      const tomorrowRes = await fetch("/api/preload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "tomorrow" }),
      });
      const tomorrowJson = await tomorrowRes.json();
      if (!tomorrowRes.ok) {
        setPreloadStatus(
          `${summaries.join(" · ")} · Tomorrow failed: ${tomorrowJson.error || "error"}`
        );
        return;
      }
      for (const r of tomorrowJson.results || []) summaries.push(formatResult(r));
      setPreloadStatus(summaries.join(" · ") || "Preload complete.");
    } catch (err) {
      setPreloadStatus(
        err instanceof Error ? err.message : "Preload request failed."
      );
    } finally {
      setPreloading(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  };

  if (!settings) {
    return (
      <AppShell>
        <div className="surface-card py-12 text-center text-sm text-[var(--muted)]">
          Loading preferences...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="px-1">
          <h1 className="font-serif-book text-2xl sm:text-3xl font-medium">
            Settings
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Signed in as {settings.userEmail}
          </p>
        </div>

        {/* Display Theme */}
        <section className="surface-card space-y-3">
          <h2 className="font-serif-book text-xl font-medium">Display</h2>
          <p className="text-xs text-[var(--muted)]">
            Auto uses Candlelight Ink dark mode between 19:00 and 05:59 SAST for comfortable 3 AM practice.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(["auto", "dark", "light"] as ThemeMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateField("themeMode", t)}
                className={`py-2.5 rounded-xl border text-xs font-medium cursor-pointer ${
                  settings.themeMode === t
                    ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent)]"
                    : "border-[var(--border)] text-[var(--muted)]"
                }`}
              >
                {t === "auto" ? "Auto (SAST)" : t === "dark" ? "Candlelight" : "Paper"}
              </button>
            ))}
          </div>
        </section>

        {/* Default Sitting Durations */}
        <section className="surface-card space-y-4">
          <h2 className="font-serif-book text-xl font-medium">
            Default sitting durations
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Scripture (min)
              </label>
              <NumberInput
                min={1}
                max={45}
                fallback={4}
                className="input-field text-sm tabular-nums"
                value={settings.scriptureMin}
                onChange={(val) => updateField("scriptureMin", val)}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Jesus Prayer (min)
              </label>
              <NumberInput
                min={1}
                max={10}
                fallback={1}
                className="input-field text-sm tabular-nums"
                value={settings.jesusPrayerMin}
                onChange={(val) => updateField("jesusPrayerMin", val)}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--accent)] font-medium">
                Focused Attention (min)
              </label>
              <NumberInput
                min={1}
                max={90}
                fallback={15}
                className="input-field text-sm tabular-nums"
                value={settings.focusedMin}
                onChange={(val) => updateField("focusedMin", val)}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--accent)] font-medium">
                Open Awareness (min)
              </label>
              <NumberInput
                min={1}
                max={90}
                fallback={15}
                className="input-field text-sm tabular-nums"
                value={settings.openMin}
                onChange={(val) => updateField("openMin", val)}
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={settings.bellEnabled}
              onChange={(e) => updateField("bellEnabled", e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4"
            />
            <span>Play gentle 432 Hz singing bowl chimes</span>
          </label>
        </section>

        {/* Natural Read Back Voice */}
        <section className="surface-card space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-serif-book text-xl font-medium">
              Natural Read Back voice
            </h2>
            <VoicePlayer
              text="The Lord is my shepherd; there is nothing I shall want. Fresh and green are the pastures where he gives me repose."
              cacheKeyPrefix={`preview_${settings.ttsVoice}`}
              label="Preview voice"
              compact
              preferredVoice={settings.ttsVoice}
              preferredSpeed={settings.ttsSpeed}
              allowLiveFetch
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Gemini voice
              </label>
              <select
                className="input-field text-sm"
                value={settings.ttsVoice}
                onChange={(e) => updateField("ttsVoice", e.target.value)}
              >
                {GEMINI_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Default pace ({settings.ttsSpeed}x)
              </label>
              <input
                type="range"
                min={0.8}
                max={1.15}
                step={0.05}
                className="w-full accent-[var(--accent)] mt-2.5"
                value={settings.ttsSpeed}
                onChange={(e) => updateField("ttsSpeed", parseFloat(e.target.value))}
              />
            </div>
          </div>
        </section>

        {/* Daily Nudges & Notifications */}
        <section className="surface-card space-y-4">
          <h2 className="font-serif-book text-xl font-medium">
            Daily nudges (SAST)
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Midday Anchor nudge
              </label>
              <input
                type="time"
                className="input-field text-sm tabular-nums"
                value={settings.middayNudgeTime}
                onChange={(e) => updateField("middayNudgeTime", e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[var(--muted)]">
                Evening Review nudge
              </label>
              <input
                type="time"
                className="input-field text-sm tabular-nums"
                value={settings.eveningNudgeTime}
                onChange={(e) => updateField("eveningNudgeTime", e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleEnablePush}
              className="btn-secondary text-sm"
            >
              <Bell className="w-4 h-4" />
              Enable Web Push on this device
            </button>
            {pushStatus && (
              <span className="text-xs text-[var(--muted)]">{pushStatus}</span>
            )}
          </div>
        </section>

        {/* Morning Preload */}
        <section className="surface-card space-y-3">
          <h2 className="font-serif-book text-xl font-medium">
            Morning preload
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Overnight between 20:00 and 01:00 SAST, OneDay clears yesterday&apos;s temporary cache and preloads tomorrow&apos;s readings, context, entry angles, and natural voices in gentle passes so 3 AM starts instantly. If a voice isn&apos;t cached by 3 AM, Read aloud switches straight to your device voice.
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handlePreloadNow}
              disabled={preloading}
              className="btn-secondary w-full sm:w-auto justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${preloading ? "animate-spin" : ""}`} />
              {preloading ? "Preloading..." : "Preload today & tomorrow now"}
            </button>
            {preloadStatus && (
              <span className="text-xs text-[var(--muted)]">{preloadStatus}</span>
            )}
          </div>
        </section>

        {/* Prayers & AI Commentary Prompt */}
        <section className="surface-card space-y-4">
          <h2 className="font-serif-book text-xl font-medium">
            Prayers &amp; exegesis prompt
          </h2>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs text-[var(--muted)]">
                Serenity Prayer
              </label>
              <button
                type="button"
                onClick={() =>
                  updateField("serenityPrayer", DEFAULT_PRAYERS.serenity)
                }
                className="btn-quiet text-xs py-0.5 px-2 text-[var(--accent)]"
              >
                Reset to full prayer
              </button>
            </div>
            <textarea
              rows={10}
              className="input-field text-sm min-h-[220px]"
              value={settings.serenityPrayer}
              onChange={(e) => updateField("serenityPrayer", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-[var(--muted)]">
              Personal Prayer prompt
            </label>
            <input
              type="text"
              className="input-field text-sm"
              value={settings.personalPrayer}
              onChange={(e) => updateField("personalPrayer", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-[var(--muted)]">
              Jesus Prayer
            </label>
            <input
              type="text"
              className="input-field text-sm"
              value={settings.jesusPrayer}
              onChange={(e) => updateField("jesusPrayer", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-[var(--muted)]">
              AI Exegesis instruction
            </label>
            <textarea
              className="input-field text-sm"
              value={settings.exegesisPrompt}
              onChange={(e) => updateField("exegesisPrompt", e.target.value)}
            />
          </div>
        </section>

        {/* Phase 2 Samsung Phone Widget Pairing */}
        <section className="surface-card space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="font-serif-book text-xl font-medium">
              Samsung widget sync token
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Paste this private token once into the OneDay Companion Android app to power your home-screen anchor widget and exact native notifications.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              className="input-field text-xs tabular-nums flex-1"
              value={settings.widgetApiToken}
            />
            <button
              type="button"
              onClick={handleCopyToken}
              className="btn-secondary text-xs"
            >
              {copiedToken ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedToken ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleRegenerateToken}
              className="btn-quiet text-xs"
              title="Rotate token"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Contemplative Resources */}
        <section className="surface-card space-y-3">
          <h2 className="font-serif-book text-xl font-medium">
            Contemplative resources
          </h2>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <a
              href="https://www.youtube.com/@BishopBarron/videos"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary flex-1 justify-between"
            >
              <span>Bishop Barron • Word on Fire</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            <a
              href="https://universalis.com/africa.safrica/mass.htm"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary flex-1 justify-between"
            >
              <span>Universalis SA</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </section>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-primary flex-1"
          >
            {saving
              ? "Saving..."
              : savedNotice
                ? "Preferences saved ✓"
                : "Save preferences"}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="btn-quiet text-[var(--danger)]"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </AppShell>
  );
}
