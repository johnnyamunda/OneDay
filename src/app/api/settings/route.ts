import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getSerenityPrayerAudioUrl } from "@/lib/daily-preload";
import { getOrCreateSettings, mapSettingsRow } from "@/lib/settings-service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const settings = await getOrCreateSettings(auth.supabase, auth.user.email!);
  const serenityAudioUrl = await getSerenityPrayerAudioUrl(
    createAdminSupabaseClient(),
    auth.supabase,
    settings.serenityPrayer
  ).catch(() => null);
  return NextResponse.json({ settings, serenityAudioUrl });
}

export async function PUT(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  await getOrCreateSettings(auth.supabase, auth.user.email!);

  const patch: Record<string, unknown> = {};
  const map: Array<[string, string]> = [
    ["scriptureMin", "scripture_min"],
    ["reflectionMin", "reflection_min"],
    ["prayerMin", "prayer_min"],
    ["jesusPrayerMin", "jesus_prayer_min"],
    ["focusedMin", "focused_min"],
    ["openMin", "open_min"],
    ["autoAdvance", "auto_advance"],
    ["bellEnabled", "bell_enabled"],
    ["themeMode", "theme_mode"],
    ["ttsVoice", "tts_voice"],
    ["ttsSpeed", "tts_speed"],
    ["middayNudgeTime", "midday_nudge_time"],
    ["eveningNudgeTime", "evening_nudge_time"],
    ["serenityPrayer", "serenity_prayer"],
    ["personalPrayer", "personal_prayer"],
    ["jesusPrayer", "jesus_prayer"],
    ["universalisUrl", "universalis_url"],
    ["exegesisPrompt", "exegesis_prompt"],
    ["legacyPractices", "legacy_practices"],
    ["legacyMinutes", "legacy_minutes"],
    ["legacyMinutesIsEstimate", "legacy_minutes_is_estimate"],
    ["legacyStreak", "legacy_streak"],
    ["legacyLastDate", "legacy_last_date"],
  ];

  for (const [camel, snake] of map) {
    if (body[camel] !== undefined) patch[snake] = body[camel];
  }

  if (body.regenerateWidgetToken === true) {
    patch.widget_api_token = crypto.randomBytes(24).toString("hex");
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "No changes provided." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("user_profile_settings")
    .update(patch)
    .eq("user_email", auth.user.email!)
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || "Failed to save settings." },
      { status: 500 }
    );
  }

  return NextResponse.json({ settings: mapSettingsRow(data) });
}
