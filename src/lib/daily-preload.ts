import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addDaysToDateKey,
  isSaturdaySAST,
  toCompactDateKey,
} from "./sast";
import { getSaturdayBeautifulReading } from "./saturday-readings";
import {
  fetchDailyUniversalis,
  fetchUniversalisSaintWithDiag,
} from "./universalis";
import { pcmToWavBuffer, validateWavSpeechIntegrity } from "./pcm-to-wav";
import { sanitizeForSpeech } from "./text-formatter";
import { mapSettingsRow } from "./settings-service";
import type {
  EntryAngles,
  ReadingItem,
  SaintOfDay,
  UserProfileSettings,
} from "./types";

const SIGNED_URL_TTL_SECONDS = 60 * 60 * 12;

export const SERENITY_PRAYER_VOICE = "Charon";
export const PERMANENT_TTS_DATE_KEY = "permanent";

export function buildTtsInputText(clipped: string): string {
  return clipped.trim();
}

export interface TtsCacheIdentity {
  clipped: string;
  cacheKey: string;
  storagePath: string;
}

export function computeTtsCacheIdentity(params: {
  dateKey: string;
  cacheKeyPrefix: string;
  voiceName: string;
  text: string;
  readingTitle?: string;
  isPatristic?: boolean;
}): TtsCacheIdentity {
  const cleanedText = sanitizeForSpeech(
    params.text,
    params.readingTitle || "",
    Boolean(params.isPatristic)
  );
  const clipped = cleanedText.slice(0, 4800);
  const hash = crypto
    .createHash("sha256")
    .update(`${params.voiceName}:${clipped}`)
    .digest("hex")
    .slice(0, 20);
  const safePrefix = (params.cacheKeyPrefix || "audio").replace(
    /[^a-z0-9_-]/gi,
    ""
  );
  return {
    clipped,
    cacheKey: `${params.dateKey}_${safePrefix}_${params.voiceName}_${hash}`,
    storagePath: `${params.dateKey}/${safePrefix}-${params.voiceName}-${hash}.wav`,
  };
}

export class TimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} (after ${Math.round(ms / 1000)}s)`);
    this.name = "TimeoutError";
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = "Operation timed out"
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function isQuotaExhaustedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /429|RESOURCE_EXHAUSTED|quota|GenerateRequestsPerDay/i.test(msg);
}

export function isTransientGeminiError(err: unknown): boolean {
  if (isQuotaExhaustedError(err)) return false;
  if (err instanceof TimeoutError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /503|500|502|504|UNAVAILABLE|overloaded|timed out|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    msg
  );
}

export function resolveOvernightPreloadDateKey(
  dateKey: string,
  sastHour: number
): string {
  return sastHour >= 17 ? addDaysToDateKey(dateKey, 1) : dateKey;
}

async function withTransientRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1,
  delayMs = 1500
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientGeminiError(err)) {
        throw err;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export async function generateExegesisText(params: {
  apiKey: string;
  exegesisPrompt: string;
  readingTitle: string;
  readingText: string;
  timeoutMs?: number;
}): Promise<string> {
  const timeoutMs = params.timeoutMs ?? 15000;
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const response = await withTimeout(
    ai.models.generateContent({
      model,
      contents: `${params.exegesisPrompt}\n\nPassage title: ${params.readingTitle}\n\n${params.readingText}`,
      config: {
        temperature: 0.45,
        maxOutputTokens: 900,
      },
    }),
    timeoutMs,
    "Context generation timed out"
  );

  const exegesis = response.text?.trim();
  if (!exegesis) {
    throw new Error("Empty response from Gemini.");
  }
  return exegesis;
}

export async function generateEntryAnglesData(params: {
  apiKey: string;
  readingTitle: string;
  readingText: string;
  timeoutMs?: number;
}): Promise<EntryAngles> {
  const timeoutMs = params.timeoutMs ?? 15000;
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const prompt = [
    "You are a quiet, grounded Catholic/Christian spiritual director helping someone pray at 3:30 AM when today's Scripture reading feels dry or flat.",
    "Do NOT preach, flatter, or write long essays. Keep every word crisp, warm, and honest.",
    "Return three concise entry doors into this exact passage:",
    "1. phraseToSitWith: one short direct phrase (5-12 words) quoted from the passage, plus a 1-sentence note on why it carries quiet weight.",
    "2. humanTension: 1-2 short sentences naming the ordinary human struggle inside the passage (waiting, doubt, weariness, pride, fear, mercy).",
    "3. groundedQuestion: one concrete, plain-English question for today (no clichés, no churchy jargon).",
    `Reading: ${params.readingTitle}`,
    params.readingText,
  ].join("\n\n");

  const response = await withTimeout(
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.55,
        maxOutputTokens: 500,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            phraseToSitWith: {
              type: Type.OBJECT,
              properties: {
                phrase: { type: Type.STRING },
                note: { type: Type.STRING },
              },
              required: ["phrase", "note"],
            },
            humanTension: { type: Type.STRING },
            groundedQuestion: { type: Type.STRING },
          },
          required: ["phraseToSitWith", "humanTension", "groundedQuestion"],
        },
      },
    }),
    timeoutMs,
    "Entry angles timed out"
  );

  const parsed = JSON.parse(response.text || "{}") as EntryAngles;
  if (
    !parsed.phraseToSitWith?.phrase ||
    !parsed.humanTension ||
    !parsed.groundedQuestion
  ) {
    throw new Error("Incomplete entry angles returned by Gemini.");
  }
  return parsed;
}

export async function generateFallbackSaintOfDay(params: {
  apiKey: string;
  dateKey: string;
  liturgicalTitle: string;
  liturgicalMeta?: string;
  timeoutMs?: number;
}): Promise<SaintOfDay | null> {
  const timeoutMs = params.timeoutMs ?? 15000;
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const prompt = [
    "You are providing a brief, accurate Catholic liturgical note for the Saint, Memorial, or Feast observed on this exact calendar date in the Southern African / General Roman Calendar.",
    `Date: ${params.dateKey}`,
    `Liturgical day: ${params.liturgicalTitle}`,
    params.liturgicalMeta ? `Liturgical details: ${params.liturgicalMeta}` : "",
    "Examples: 31 December = Pope St Silvester I; 1 January = Mary, the Holy Mother of God; 2 January = Sts Basil the Great and Gregory Nazianzen.",
    "Write a calm, accurate, mainstream Catholic biography or feast note of 85-135 words in plain South African English.",
    "Do not invent facts. If no saint, memorial, or feast is observed on this date, set hasSaint to false and leave title and summary empty.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const response = await withTimeout(
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.25,
        maxOutputTokens: 350,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hasSaint: { type: Type.BOOLEAN },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ["hasSaint", "title", "summary"],
        },
      },
    }),
    timeoutMs,
    "Saint fallback timed out"
  );

  const parsed = JSON.parse(response.text || "{}") as {
    hasSaint?: boolean;
    title?: string;
    summary?: string;
  };
  if (
    !parsed.hasSaint ||
    !parsed.title?.trim() ||
    !parsed.summary?.trim() ||
    parsed.summary.trim().length < 30
  ) {
    return null;
  }

  return {
    title: parsed.title.trim(),
    summary: parsed.summary.trim(),
    sourceUrl: `https://universalis.com/africa.safrica/${toCompactDateKey(
      params.dateKey
    )}/today.htm`,
  };
}

export async function generateAndCacheTtsAudio(params: {
  admin: SupabaseClient;
  dbClient: SupabaseClient;
  dateKey: string;
  cacheKeyPrefix: string;
  voiceName: string;
  text: string;
  readingTitle?: string;
  isPatristic?: boolean;
  timeoutMs?: number;
  force?: boolean;
}): Promise<{
  audioUrl: string;
  voiceName: string;
  cached: boolean;
  cacheKey: string;
}> {
  const timeoutMs = params.timeoutMs ?? 25000;
  const { clipped, cacheKey, storagePath } = computeTtsCacheIdentity({
    dateKey: params.dateKey,
    cacheKeyPrefix: params.cacheKeyPrefix,
    voiceName: params.voiceName,
    text: params.text,
    readingTitle: params.readingTitle,
    isPatristic: params.isPatristic,
  });

  // Check Supabase Storage cache first for instant replay across Tablet / Phone / Web
  if (!params.force) {
    const { data: existing } = await params.dbClient
      .from("tts_audio_cache")
      .select("storage_path")
      .eq("cache_key", cacheKey)
      .maybeSingle();

    if (existing?.storage_path) {
      const { data: signed } = await params.admin.storage
        .from("tts-audio")
        .createSignedUrl(existing.storage_path, SIGNED_URL_TTL_SECONDS);
      if (signed?.signedUrl) {
        return {
          audioUrl: signed.signedUrl,
          voiceName: params.voiceName,
          cached: true,
          cacheKey,
        };
      }
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured yet on this deployment.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const ttsModel = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";

  const response = await withTimeout(
    ai.models.generateContent({
      model: ttsModel,
      contents: [
        {
          parts: [
            {
              text: buildTtsInputText(clipped),
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName,
            },
          },
        },
      },
    }),
    timeoutMs,
    "Natural voice timed out"
  );

  const inlineData =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inlineData?.data) {
    throw new Error("No audio data returned by Gemini TTS.");
  }

  const finishReason = response.candidates?.[0]?.finishReason;
  const rawBytes = Buffer.from(inlineData.data, "base64");
  const mimeType = inlineData.mimeType || "audio/L16;rate=24000";
  const isAlreadyWav = mimeType.toLowerCase().includes("wav");
  const wavBuffer = isAlreadyWav ? rawBytes : pcmToWavBuffer(rawBytes, 24000, 1, 16);

  const integrity = validateWavSpeechIntegrity(wavBuffer);
  if (!integrity.ok) {
    const finishNote =
      finishReason && finishReason !== "STOP"
        ? `, finishReason=${finishReason}`
        : "";
    throw new Error(
      `Generated audio failed integrity check: ${integrity.reason} (${integrity.trailingSilenceSec}s trailing silence in ${integrity.durationSec.toFixed(1)}s clip${finishNote})`
    );
  }

  const { error: uploadErr } = await params.admin.storage
    .from("tts-audio")
    .upload(storagePath, wavBuffer, {
      contentType: "audio/wav",
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  await params.dbClient.from("tts_audio_cache").upsert({
    cache_key: cacheKey,
    storage_path: storagePath,
    mime_type: "audio/wav",
    voice_name: params.voiceName,
    created_at: new Date().toISOString(),
  });

  const { data: signed, error: signErr } = await params.admin.storage
    .from("tts-audio")
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  if (signErr || !signed?.signedUrl) {
    throw new Error("Could not create playback URL for cached audio.");
  }

  return {
    audioUrl: signed.signedUrl,
    voiceName: params.voiceName,
    cached: false,
    cacheKey,
  };
}

export async function getSerenityPrayerAudioUrl(
  admin: SupabaseClient,
  dbClient: SupabaseClient,
  serenityText: string
): Promise<string | null> {
  const { cacheKey } = computeTtsCacheIdentity({
    dateKey: PERMANENT_TTS_DATE_KEY,
    cacheKeyPrefix: "serenity_prayer",
    voiceName: SERENITY_PRAYER_VOICE,
    text: serenityText,
    readingTitle: "",
    isPatristic: false,
  });

  const { data: existing } = await dbClient
    .from("tts_audio_cache")
    .select("storage_path")
    .eq("cache_key", cacheKey)
    .maybeSingle();

  if (!existing?.storage_path) return null;

  const { data: signed } = await admin.storage
    .from("tts-audio")
    .createSignedUrl(existing.storage_path, SIGNED_URL_TTL_SECONDS);

  return signed?.signedUrl || null;
}

export async function ensureSerenityPrayerAudio(
  admin: SupabaseClient,
  serenityText: string,
  timeoutMs = 48000,
  force = false
): Promise<{
  audioUrl: string;
  voiceName: string;
  cached: boolean;
  cacheKey: string;
}> {
  return generateAndCacheTtsAudio({
    admin,
    dbClient: admin,
    dateKey: PERMANENT_TTS_DATE_KEY,
    cacheKeyPrefix: "serenity_prayer",
    voiceName: SERENITY_PRAYER_VOICE,
    text: serenityText,
    readingTitle: "",
    isPatristic: false,
    timeoutMs,
    force,
  });
}

export async function cleanupExpiredDailyCaches(
  admin: SupabaseClient,
  keepFromDateKey: string
): Promise<{
  removedAudioFiles: number;
  removedTtsRows: number;
  cutoffDate: string;
}> {
  let removedAudioFiles = 0;
  let removedTtsRows = 0;

  const { data: ttsRows } = await admin
    .from("tts_audio_cache")
    .select("cache_key, storage_path");

  const expiredRows = (ttsRows || []).filter((row) => {
    const key = String(row.cache_key || "");
    if (!/^\d{4}-\d{2}-\d{2}_/.test(key)) return false;
    return key.slice(0, 10) < keepFromDateKey;
  });

  if (expiredRows.length > 0) {
    const paths = expiredRows
      .map((r) => String(r.storage_path || ""))
      .filter(Boolean);
    for (let i = 0; i < paths.length; i += 50) {
      const chunk = paths.slice(i, i + 50);
      const { error } = await admin.storage.from("tts-audio").remove(chunk);
      if (!error) removedAudioFiles += chunk.length;
    }

    const keys = expiredRows.map((r) => String(r.cache_key));
    for (let i = 0; i < keys.length; i += 50) {
      const chunk = keys.slice(i, i + 50);
      const { error } = await admin
        .from("tts_audio_cache")
        .delete()
        .in("cache_key", chunk);
      if (!error) removedTtsRows += chunk.length;
    }
  }

  // Delete strictly older ephemeral reading, exegesis, and entry angle caches.
  // Never touches practice_sessions, reflections, daily_reviews, daily_anchors, intentions, or settings.
  await admin.from("exegesis_cache").delete().lt("date_key", keepFromDateKey);
  await admin
    .from("daily_readings_cache")
    .delete()
    .lt("date_key", keepFromDateKey);

  return {
    removedAudioFiles,
    removedTtsRows,
    cutoffDate: keepFromDateKey,
  };
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        await worker(items[index]);
      }
    }
  );
  await Promise.all(runners);
}

export interface PreloadStats {
  dateKey: string;
  readingsCount: number;
  exegesisReady: number;
  exegesisGenerated: number;
  anglesReady: number;
  anglesGenerated: number;
  ttsReady: number;
  ttsGenerated: number;
  ttsFailed: number;
  ttsRemaining: number;
  ttsQuotaExhausted?: boolean;
  ttsErrors?: string[];
  saintSource?: "cache" | "universalis" | "fallback" | "none";
  saintDiagnostic?: string;
  elapsedMs: number;
}

export async function preloadDateContent(
  admin: SupabaseClient,
  dateKey: string,
  options?: {
    includeAudio?: boolean;
    ttsTimeoutMs?: number;
    maxTtsPerRun?: number;
    minRemainingMsForTts?: number;
  }
): Promise<PreloadStats> {
  const startedAt = Date.now();
  const includeAudio = options?.includeAudio !== false;
  const ttsTimeoutMs = options?.ttsTimeoutMs ?? 48000;
  const maxTtsPerRun = options?.maxTtsPerRun ?? 2;
  const minRemainingMsForTts = options?.minRemainingMsForTts ?? 20000;
  const apiKey = process.env.GEMINI_API_KEY;

  const { data: settingsRow } = await admin
    .from("user_profile_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  const settings: UserProfileSettings | null = settingsRow
    ? mapSettingsRow(settingsRow)
    : null;
  const voiceName = settings?.ttsVoice || "Charon";
  const exegesisPrompt =
    settings?.exegesisPrompt ||
    "You are a thoughtful biblical scholar and spiritual director writing for a personal Christian meditation practice. Provide a clear, accessible exegesis of the provided Scripture passage. Explain the literary and historical context, clarify difficult words, and highlight practical spiritual meaning. Keep readability at Grade 7-9, maintain mainstream Catholic/Christian theological continuity, refer briefly to Church Fathers only if directly helpful, and avoid eccentric or speculative claims. Length: 350-450 words.";

  // 1. Ensure daily_readings_cache is populated for dateKey
  let liturgicalTitle = dateKey;
  let liturgicalMeta = "";
  let readings: ReadingItem[] = [];
  let saint: SaintOfDay | null = null;
  let saintSource: PreloadStats["saintSource"] = "none";
  let saintDiagnostic: string | undefined;

  const { data: cachedReadingRow } = await admin
    .from("daily_readings_cache")
    .select("*")
    .eq("date_key", dateKey)
    .maybeSingle();

  if (
    cachedReadingRow &&
    Array.isArray(cachedReadingRow.readings_json) &&
    cachedReadingRow.readings_json.length > 0
  ) {
    liturgicalTitle = cachedReadingRow.liturgical_title || dateKey;
    liturgicalMeta = cachedReadingRow.liturgical_meta || "";
    readings = cachedReadingRow.readings_json as ReadingItem[];
    saint = (cachedReadingRow.saint_json as SaintOfDay | null) || null;
    if (saint) {
      saintSource = "cache";
    } else {
      try {
        const diagRes = await fetchUniversalisSaintWithDiag(dateKey);
        if (diagRes.saint) {
          saint = diagRes.saint;
          saintSource = "universalis";
        } else {
          saintDiagnostic = diagRes.diagnostic;
        }
      } catch (err) {
        saintDiagnostic = err instanceof Error ? err.message : String(err);
      }

      if (!saint && apiKey) {
        try {
          const fallbackSaint = await generateFallbackSaintOfDay({
            apiKey,
            dateKey,
            liturgicalTitle,
            liturgicalMeta,
          });
          if (fallbackSaint) {
            saint = fallbackSaint;
            saintSource = "fallback";
          }
        } catch (err) {
          const fbMsg = err instanceof Error ? err.message : String(err);
          saintDiagnostic = saintDiagnostic
            ? `${saintDiagnostic}; fallback: ${fbMsg}`
            : `fallback: ${fbMsg}`;
        }
      }

      if (saint) {
        await admin
          .from("daily_readings_cache")
          .update({ saint_json: saint })
          .eq("date_key", dateKey);
      }
    }
  } else {
    const live = await fetchDailyUniversalis(dateKey);
    liturgicalTitle = live.liturgicalTitle;
    liturgicalMeta = live.liturgicalMeta;
    readings = live.readings;
    saint = live.saint;

    if (saint) {
      saintSource = "universalis";
    } else if (apiKey) {
      try {
        const fallbackSaint = await generateFallbackSaintOfDay({
          apiKey,
          dateKey,
          liturgicalTitle,
          liturgicalMeta,
        });
        if (fallbackSaint) {
          saint = fallbackSaint;
          saintSource = "fallback";
        }
      } catch (err) {
        saintDiagnostic = `fallback: ${
          err instanceof Error ? err.message : String(err)
        }`;
      }
    }

    await admin.from("daily_readings_cache").upsert({
      date_key: dateKey,
      liturgical_title: liturgicalTitle,
      liturgical_meta: liturgicalMeta,
      readings_json: readings,
      saint_json: saint,
      fetched_at: new Date().toISOString(),
    });
  }

  const finalReadings = isSaturdaySAST(dateKey)
    ? [
        ...readings.filter((r) => r.id !== "patristic"),
        getSaturdayBeautifulReading(dateKey),
      ]
    : readings.filter((r) => r.id !== "patristic");

  // 2. Ensure exegesis_markdown + entry_angles_json exist for every reading
  const { data: existingCacheRows } = await admin
    .from("exegesis_cache")
    .select("reading_id, exegesis_markdown, entry_angles_json")
    .eq("date_key", dateKey);

  const cacheByReading = new Map<
    string,
    { exegesis: string | null; angles: EntryAngles | null }
  >();
  for (const row of existingCacheRows || []) {
    cacheByReading.set(row.reading_id, {
      exegesis: row.exegesis_markdown || null,
      angles: (row.entry_angles_json as EntryAngles | null) || null,
    });
  }

  let exegesisReady = 0;
  let exegesisGenerated = 0;
  let anglesReady = 0;
  let anglesGenerated = 0;

  interface TextTask {
    reading: ReadingItem;
    kind: "exegesis" | "angles";
  }
  const textTasks: TextTask[] = [];

  for (const r of finalReadings) {
    const entry = cacheByReading.get(r.id);
    if (entry?.exegesis) {
      exegesisReady += 1;
    } else if (apiKey) {
      textTasks.push({ reading: r, kind: "exegesis" });
    }
    if (entry?.angles) {
      anglesReady += 1;
    } else if (apiKey) {
      textTasks.push({ reading: r, kind: "angles" });
    }
  }

  if (textTasks.length > 0 && apiKey) {
    await runWithConcurrency(textTasks, 2, async (task) => {
      try {
        if (task.kind === "exegesis") {
          const markdown = await withTransientRetry(
            () =>
              generateExegesisText({
                apiKey,
                exegesisPrompt,
                readingTitle: task.reading.title,
                readingText: task.reading.content,
                timeoutMs: 18000,
              }),
            1,
            1500
          );
          await admin.from("exegesis_cache").upsert(
            {
              date_key: dateKey,
              reading_id: task.reading.id,
              reading_title: task.reading.title,
              exegesis_markdown: markdown,
            },
            { onConflict: "date_key,reading_id" }
          );
          exegesisReady += 1;
          exegesisGenerated += 1;
        } else {
          const angles = await withTransientRetry(
            () =>
              generateEntryAnglesData({
                apiKey,
                readingTitle: task.reading.title,
                readingText: task.reading.content,
                timeoutMs: 18000,
              }),
            1,
            1500
          );
          await admin.from("exegesis_cache").upsert(
            {
              date_key: dateKey,
              reading_id: task.reading.id,
              reading_title: task.reading.title,
              entry_angles_json: angles,
            },
            { onConflict: "date_key,reading_id" }
          );
          anglesReady += 1;
          anglesGenerated += 1;
        }
      } catch {
        // Leave missing so next preload or on-demand call can retry cleanly.
      }
    });
  }

  // 3. Ensure Natural TTS audio is pre-generated for readings + saint bio
  let ttsReady = 0;
  let ttsGenerated = 0;
  let ttsFailed = 0;
  let ttsRemaining = 0;
  let quotaExhausted = false;
  let ttsAttempts = 0;
  const ttsErrors: string[] = [];

  if (includeAudio) {
    interface AudioTarget {
      prefix: string;
      text: string;
      readingTitle: string;
      isPatristic: boolean;
      cacheKey: string;
    }

    const targets: AudioTarget[] = finalReadings.map((r) => {
      const id = computeTtsCacheIdentity({
        dateKey,
        cacheKeyPrefix: r.id,
        voiceName,
        text: r.content,
        readingTitle: r.title,
        isPatristic: Boolean(r.isPatristic),
      });
      return {
        prefix: r.id,
        text: r.content,
        readingTitle: r.title,
        isPatristic: Boolean(r.isPatristic),
        cacheKey: id.cacheKey,
      };
    });

    if (saint?.summary) {
      const saintText = `${saint.title}. ${saint.summary}`;
      const id = computeTtsCacheIdentity({
        dateKey,
        cacheKeyPrefix: "saint_bio",
        voiceName,
        text: saintText,
        readingTitle: "",
        isPatristic: false,
      });
      targets.push({
        prefix: "saint_bio",
        text: saintText,
        readingTitle: "",
        isPatristic: false,
        cacheKey: id.cacheKey,
      });
    }

    const expectedKeys = targets.map((t) => t.cacheKey);
    const { data: existingAudio } =
      expectedKeys.length > 0
        ? await admin
            .from("tts_audio_cache")
            .select("cache_key")
            .in("cache_key", expectedKeys)
        : { data: [] };

    const existingSet = new Set(
      (existingAudio || []).map((row) => String(row.cache_key))
    );
    const missingTargets = targets.filter((t) => !existingSet.has(t.cacheKey));
    ttsReady = targets.length - missingTargets.length;

    const remainingMs = 54000 - (Date.now() - startedAt);
    if (
      missingTargets.length > 0 &&
      apiKey &&
      remainingMs >= minRemainingMsForTts
    ) {
      const batch = missingTargets.slice(0, Math.max(0, maxTtsPerRun));
      const effectiveTtsTimeout = Math.min(ttsTimeoutMs, remainingMs);
      await runWithConcurrency(
        batch,
        Math.min(2, batch.length),
        async (target) => {
          if (quotaExhausted) return;
          ttsAttempts += 1;
          try {
            const result = await generateAndCacheTtsAudio({
              admin,
              dbClient: admin,
              dateKey,
              cacheKeyPrefix: target.prefix,
              voiceName,
              text: target.text,
              readingTitle: target.readingTitle,
              isPatristic: target.isPatristic,
              timeoutMs: effectiveTtsTimeout,
            });
            ttsReady += 1;
            if (!result.cached) ttsGenerated += 1;
          } catch (err) {
            if (isQuotaExhaustedError(err)) {
              quotaExhausted = true;
            }
            ttsFailed += 1;
            const msg = err instanceof Error ? err.message : String(err);
            ttsErrors.push(`${target.prefix}: ${msg}`);
          }
        }
      );
    }

    if (
      settings?.serenityPrayer?.trim() &&
      apiKey &&
      !quotaExhausted &&
      ttsAttempts < maxTtsPerRun
    ) {
      const serenityIdentity = computeTtsCacheIdentity({
        dateKey: PERMANENT_TTS_DATE_KEY,
        cacheKeyPrefix: "serenity_prayer",
        voiceName: SERENITY_PRAYER_VOICE,
        text: settings.serenityPrayer,
        readingTitle: "",
        isPatristic: false,
      });
      const { data: existingSerenity } = await admin
        .from("tts_audio_cache")
        .select("cache_key")
        .eq("cache_key", serenityIdentity.cacheKey)
        .maybeSingle();

      const remainingForSerenity = 54000 - (Date.now() - startedAt);
      if (!existingSerenity && remainingForSerenity >= minRemainingMsForTts) {
        const effectiveTtsTimeout = Math.min(ttsTimeoutMs, remainingForSerenity);
        ttsAttempts += 1;
        try {
          await ensureSerenityPrayerAudio(
            admin,
            settings.serenityPrayer,
            effectiveTtsTimeout
          );
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            quotaExhausted = true;
          }
          const msg = err instanceof Error ? err.message : String(err);
          ttsErrors.push(`serenity_prayer: ${msg}`);
        }
      }
    }

    ttsRemaining = Math.max(0, targets.length - ttsReady);
  }

  return {
    dateKey,
    readingsCount: finalReadings.length,
    exegesisReady,
    exegesisGenerated,
    anglesReady,
    anglesGenerated,
    ttsReady,
    ttsGenerated,
    ttsFailed,
    ttsRemaining,
    ...(quotaExhausted ? { ttsQuotaExhausted: true } : {}),
    ...(ttsErrors.length > 0 ? { ttsErrors } : {}),
    saintSource,
    ...(saintDiagnostic ? { saintDiagnostic } : {}),
    elapsedMs: Date.now() - startedAt,
  };
}
