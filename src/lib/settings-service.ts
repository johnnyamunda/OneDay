import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_EXEGESIS_PROMPT,
  DEFAULT_PRAYERS,
  type ThemeMode,
  type UserProfileSettings,
} from "./types";

export function mapSettingsRow(row: Record<string, any>): UserProfileSettings {
  return {
    id: row.id,
    userEmail: row.user_email,
    timezone: row.timezone || "Africa/Johannesburg",
    scriptureMin: Number(row.scripture_min) || 4,
    reflectionMin: Number(row.reflection_min) || 2,
    prayerMin: Number(row.prayer_min) || 3,
    jesusPrayerMin: Number(row.jesus_prayer_min) || 1,
    focusedMin: Number(row.focused_min) || 15,
    openMin: Number(row.open_min) || 15,
    autoAdvance: Boolean(row.auto_advance),
    bellEnabled: row.bell_enabled !== false,
    themeMode: (row.theme_mode as ThemeMode) || "auto",
    ttsVoice: row.tts_voice || "Charon",
    ttsSpeed: Number(row.tts_speed) || 0.95,
    middayNudgeTime: row.midday_nudge_time || "13:00",
    eveningNudgeTime: row.evening_nudge_time || "20:00",
    serenityPrayer: row.serenity_prayer || DEFAULT_PRAYERS.serenity,
    personalPrayer: row.personal_prayer || DEFAULT_PRAYERS.personal,
    jesusPrayer: row.jesus_prayer || DEFAULT_PRAYERS.jesus,
    universalisUrl:
      row.universalis_url || "https://universalis.com/africa.safrica/mass.htm",
    exegesisPrompt: row.exegesis_prompt || DEFAULT_EXEGESIS_PROMPT,
    legacyPractices: Number(row.legacy_practices) ?? 1624,
    legacyMinutes: Number(row.legacy_minutes) ?? 60000,
    legacyMinutesIsEstimate: row.legacy_minutes_is_estimate !== false,
    legacyStreak: Number(row.legacy_streak) ?? 1624,
    legacyLastDate: row.legacy_last_date || "2026-10-08",
    lastIntentionId: row.last_intention_id || null,
    lastIntentionText:
      row.last_intention_text ||
      "When I notice myself becoming impatient, I will pause, take one conscious breath, and soften my shoulders.",
    widgetApiToken: row.widget_api_token || "",
  };
}

export async function getOrCreateSettings(
  supabase: SupabaseClient,
  email: string
): Promise<UserProfileSettings> {
  const { data: existing, error } = await supabase
    .from("user_profile_settings")
    .select("*")
    .eq("user_email", email)
    .maybeSingle();

  if (existing && !error) {
    return mapSettingsRow(existing);
  }

  const { data: created, error: insertError } = await supabase
    .from("user_profile_settings")
    .insert({ user_email: email })
    .select("*")
    .single();

  if (insertError || !created) {
    throw new Error(insertError?.message || "Could not initialize settings row.");
  }

  return mapSettingsRow(created);
}
