import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getDateKeySAST } from "@/lib/sast";
import { getOrCreateSettings } from "@/lib/settings-service";
import {
  generateAndCacheTtsAudio,
  PERMANENT_TTS_DATE_KEY,
  TimeoutError,
} from "@/lib/daily-preload";

export const runtime = "nodejs";
export const maxDuration = 25;

export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    cacheKeyPrefix?: string;
    readingTitle?: string;
    isPatristic?: boolean;
    voiceName?: string;
    permanent?: boolean;
  };

  const rawText = body.text?.trim();
  if (!rawText) {
    return NextResponse.json({ error: "No text to read aloud." }, { status: 400 });
  }

  const settings = await getOrCreateSettings(auth.supabase, auth.user.email!);
  const voiceName = body.voiceName?.trim() || settings.ttsVoice || "Charon";
  const dateKey = body.permanent ? PERMANENT_TTS_DATE_KEY : getDateKeySAST();
  const admin = createAdminSupabaseClient();

  try {
    const result = await generateAndCacheTtsAudio({
      admin,
      dbClient: auth.supabase,
      dateKey,
      cacheKeyPrefix: body.cacheKeyPrefix || "audio",
      voiceName,
      text: rawText,
      readingTitle: body.readingTitle || "",
      isPatristic: Boolean(body.isPatristic),
      timeoutMs: 10000,
    });

    return NextResponse.json({
      audioUrl: result.audioUrl,
      voiceName: result.voiceName,
      cached: result.cached,
    });
  } catch (err) {
    if (err instanceof TimeoutError) {
      return NextResponse.json(
        { error: "Natural voice took too long" },
        { status: 504 }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    const status = /GEMINI_API_KEY is not configured/i.test(msg) ? 503 : 502;
    return NextResponse.json(
      { error: `Natural voice unavailable: ${msg}` },
      { status }
    );
  }
}
