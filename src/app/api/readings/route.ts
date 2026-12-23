import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import {
  getDateKeySAST,
  isSaturdaySAST,
  isSundaySAST,
} from "@/lib/sast";
import { getSaturdayBeautifulReading } from "@/lib/saturday-readings";
import { fetchDailyUniversalis } from "@/lib/universalis";
import { getOrCreateSettings } from "@/lib/settings-service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { computeTtsCacheIdentity } from "@/lib/daily-preload";
import type {
  DailyReadingsResponse,
  EntryAngles,
  ReadingItem,
  SaintOfDay,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function GET(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get("refresh") === "1";
  const dateKey = getDateKeySAST();
  const isSaturday = isSaturdaySAST(dateKey);
  const isSunday = isSundaySAST(dateKey);

  try {
    let liturgicalTitle = "";
    let liturgicalMeta = "";
    let readings: ReadingItem[] = [];
    let saint: SaintOfDay | null = null;
    let cached = false;

    if (!forceRefresh) {
      const { data: cachedRow } = await auth.supabase
        .from("daily_readings_cache")
        .select("*")
        .eq("date_key", dateKey)
        .maybeSingle();

      if (
        cachedRow &&
        Array.isArray(cachedRow.readings_json) &&
        cachedRow.readings_json.length > 0
      ) {
        liturgicalTitle = cachedRow.liturgical_title || dateKey;
        liturgicalMeta = cachedRow.liturgical_meta || "";
        readings = cachedRow.readings_json as ReadingItem[];
        saint = (cachedRow.saint_json as SaintOfDay | null) || null;
        cached = true;
      }
    }

    if (!cached) {
      const live = await fetchDailyUniversalis(dateKey);
      liturgicalTitle = live.liturgicalTitle;
      liturgicalMeta = live.liturgicalMeta;
      readings = live.readings;
      saint = live.saint;

      await auth.supabase.from("daily_readings_cache").upsert({
        date_key: dateKey,
        liturgical_title: liturgicalTitle,
        liturgical_meta: liturgicalMeta,
        readings_json: readings,
        saint_json: saint,
        fetched_at: new Date().toISOString(),
      });
    }

    // Saturday ONLY: append curated Beautiful Christian Reading (without duplicating)
    const finalReadings = isSaturday
      ? [
          ...readings.filter((r) => r.id !== "patristic"),
          getSaturdayBeautifulReading(dateKey),
        ]
      : readings.filter((r) => r.id !== "patristic");

    // Attach cached AI exegesis, "Not landing today?" entry angles, and settings in parallel
    const [{ data: cacheRows }, settings] = await Promise.all([
      auth.supabase
        .from("exegesis_cache")
        .select("reading_id, exegesis_markdown, entry_angles_json")
        .eq("date_key", dateKey),
      getOrCreateSettings(auth.supabase, auth.user.email!),
    ]);

    const exegeses: Record<string, string> = {};
    const entryAngles: Record<string, EntryAngles> = {};
    for (const row of cacheRows || []) {
      if (row.exegesis_markdown) exegeses[row.reading_id] = row.exegesis_markdown;
      if (row.entry_angles_json)
        entryAngles[row.reading_id] = row.entry_angles_json as EntryAngles;
    }

    // Hydrate preloaded Natural TTS signed URLs for instant 0ms playback
    const voiceName = settings.ttsVoice || "Charon";
    const expectedEntries: Array<{ logicalKey: string; cacheKey: string }> = [];

    for (const r of finalReadings) {
      const id = computeTtsCacheIdentity({
        dateKey,
        cacheKeyPrefix: r.id,
        voiceName,
        text: r.content,
        readingTitle: r.title,
        isPatristic: Boolean(r.isPatristic),
      });
      expectedEntries.push({ logicalKey: r.id, cacheKey: id.cacheKey });

      if (exegeses[r.id]) {
        const exId = computeTtsCacheIdentity({
          dateKey,
          cacheKeyPrefix: `exegesis_${r.id}`,
          voiceName,
          text: exegeses[r.id],
          readingTitle: "",
          isPatristic: false,
        });
        expectedEntries.push({
          logicalKey: `exegesis_${r.id}`,
          cacheKey: exId.cacheKey,
        });
      }
    }

    if (saint?.summary) {
      const saintId = computeTtsCacheIdentity({
        dateKey,
        cacheKeyPrefix: "saint_bio",
        voiceName,
        text: `${saint.title}. ${saint.summary}`,
        readingTitle: "",
        isPatristic: false,
      });
      expectedEntries.push({ logicalKey: "saint_bio", cacheKey: saintId.cacheKey });
    }

    const ttsUrls: Record<string, string> = {};
    const expectedKeys = expectedEntries.map((e) => e.cacheKey);
    if (expectedKeys.length > 0) {
      const { data: ttsRows } = await auth.supabase
        .from("tts_audio_cache")
        .select("cache_key, storage_path")
        .in("cache_key", expectedKeys);

      if (ttsRows && ttsRows.length > 0) {
        const admin = createAdminSupabaseClient();
        const pathByCacheKey = new Map<string, string>(
          ttsRows.map((row) => [String(row.cache_key), String(row.storage_path)])
        );

        await Promise.all(
          expectedEntries.map(async (entry) => {
            const storagePath = pathByCacheKey.get(entry.cacheKey);
            if (!storagePath) return;
            const { data: signed } = await admin.storage
              .from("tts-audio")
              .createSignedUrl(storagePath, 60 * 60 * 12);
            if (signed?.signedUrl) {
              ttsUrls[entry.logicalKey] = signed.signedUrl;
            }
          })
        );
      }
    }

    const needsPreload =
      finalReadings.some(
        (r) => !exegeses[r.id] || !entryAngles[r.id] || !ttsUrls[r.id]
      ) || Boolean(saint?.summary && !ttsUrls["saint_bio"]);

    const payload: DailyReadingsResponse = {
      dateKey,
      liturgicalTitle,
      liturgicalMeta,
      isSaturday,
      isSunday,
      readings: finalReadings,
      saint,
      exegeses,
      entryAngles,
      ttsUrls,
      needsPreload,
      cached,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not fetch today's readings.";
    return NextResponse.json(
      {
        error: message,
        dateKey,
        isSaturday,
        isSunday,
      },
      { status: 502 }
    );
  }
}
