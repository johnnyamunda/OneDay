import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import { generateEntryAnglesData, TimeoutError } from "@/lib/daily-preload";
import type { EntryAngles } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 25;

/**
 * Quiet "Not landing today?" helper.
 * Generates 3 short, passage-specific contemplative entry points for dry mornings
 * without turning meditation into a chatty AI conversation.
 */
export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    readingId?: string;
    readingTitle?: string;
    readingText?: string;
    dateKey?: string;
    regenerate?: boolean;
  };

  const readingId = body.readingId?.trim();
  const readingTitle = body.readingTitle?.trim() || "Reading";
  const readingText = body.readingText?.trim();
  const dateKey = body.dateKey?.trim() || getDateKeySAST();

  if (!readingId || !readingText) {
    return NextResponse.json(
      { error: "Missing reading content." },
      { status: 400 }
    );
  }

  if (!body.regenerate) {
    const { data: cached } = await auth.supabase
      .from("exegesis_cache")
      .select("entry_angles_json")
      .eq("date_key", dateKey)
      .eq("reading_id", readingId)
      .maybeSingle();

    if (cached?.entry_angles_json) {
      return NextResponse.json({
        entryAngles: cached.entry_angles_json as EntryAngles,
        cached: true,
      });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured yet on this deployment." },
      { status: 503 }
    );
  }

  try {
    const parsed = await generateEntryAnglesData({
      apiKey,
      readingTitle,
      readingText,
      timeoutMs: 15000,
    });

    await auth.supabase.from("exegesis_cache").upsert(
      {
        date_key: dateKey,
        reading_id: readingId,
        reading_title: readingTitle,
        entry_angles_json: parsed,
      },
      { onConflict: "date_key,reading_id" }
    );

    return NextResponse.json({ entryAngles: parsed, cached: false });
  } catch (err) {
    if (err instanceof TimeoutError) {
      return NextResponse.json(
        { error: "Entry angles took too long. Please try again." },
        { status: 504 }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Could not prepare entry angles: ${msg}` },
      { status: 502 }
    );
  }
}
