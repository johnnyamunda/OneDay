import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getDateKeySAST, getSASTHour } from "@/lib/sast";
import {
  preloadDateContent,
  resolveOvernightPreloadDateKey,
} from "@/lib/daily-preload";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Gentle overnight preload catch-up passes (Africa/Johannesburg):
 * - 19:00 UTC (21:00 SAST), 21:00 UTC (23:00 SAST), 23:00 UTC (01:00 SAST)
 * Each pass ensures text context is ready and generates at most 2 missing
 * Natural Voice clips so Gemini's per-minute limit is respected and 3 AM is cached.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  const dateKey = getDateKeySAST();
  const currentHour = getSASTHour();
  const targetDate = resolveOvernightPreloadDateKey(dateKey, currentHour);

  const { searchParams } = new URL(request.url);
  const includeAudio = searchParams.get("audio") !== "0";

  let preload: Record<string, unknown> = {};
  try {
    preload = (await preloadDateContent(admin, targetDate, {
      includeAudio,
      maxTtsPerRun: 2,
    })) as unknown as Record<string, unknown>;
  } catch (err) {
    preload = {
      dateKey: targetDate,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  return NextResponse.json({
    targetDate,
    currentHour,
    preload,
  });
}
