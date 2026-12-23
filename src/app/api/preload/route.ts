import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { addDaysToDateKey, getDateKeySAST } from "@/lib/sast";
import {
  cleanupExpiredDailyCaches,
  preloadDateContent,
} from "@/lib/daily-preload";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    target?: "today" | "tomorrow" | "both";
  };
  const target = body.target || "today";
  const todayKey = getDateKeySAST();
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const admin = createAdminSupabaseClient();

  try {
    const cleanup = await cleanupExpiredDailyCaches(admin, todayKey);
    const results = [];

    if (target === "today" || target === "both") {
      results.push(await preloadDateContent(admin, todayKey));
    }
    if (target === "tomorrow" || target === "both") {
      results.push(await preloadDateContent(admin, tomorrowKey));
    }

    return NextResponse.json({
      success: true,
      target,
      cleanup,
      results,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Preload failed: ${msg}` },
      { status: 502 }
    );
  }
}
