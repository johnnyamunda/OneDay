import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import { getOrCreateSettings } from "@/lib/settings-service";
import { generateExegesisText, TimeoutError } from "@/lib/daily-preload";

export const runtime = "nodejs";
export const maxDuration = 30;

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

  // Return cached commentary immediately unless regeneration requested
  if (!body.regenerate) {
    const { data: cached } = await auth.supabase
      .from("exegesis_cache")
      .select("exegesis_markdown")
      .eq("date_key", dateKey)
      .eq("reading_id", readingId)
      .maybeSingle();

    if (cached?.exegesis_markdown) {
      return NextResponse.json({
        exegesis: cached.exegesis_markdown,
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
    const settings = await getOrCreateSettings(auth.supabase, auth.user.email!);
    const exegesis = await generateExegesisText({
      apiKey,
      exegesisPrompt: settings.exegesisPrompt,
      readingTitle,
      readingText,
      timeoutMs: 15000,
    });

    await auth.supabase.from("exegesis_cache").upsert(
      {
        date_key: dateKey,
        reading_id: readingId,
        reading_title: readingTitle,
        exegesis_markdown: exegesis,
      },
      { onConflict: "date_key,reading_id" }
    );

    return NextResponse.json({ exegesis, cached: false });
  } catch (err) {
    if (err instanceof TimeoutError) {
      return NextResponse.json(
        { error: "Context took too long to prepare. Please try again." },
        { status: 504 }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    const friendly = /503|unavailable|overloaded/i.test(msg)
      ? "Gemini is briefly busy right now. Please tap retry in a moment."
      : `Could not generate commentary: ${msg}`;
    return NextResponse.json({ error: friendly }, { status: 502 });
  }
}
