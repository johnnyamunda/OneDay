import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getDateKeySAST } from "@/lib/sast";

export const runtime = "nodejs";

/**
 * Token-authenticated read endpoint for Phase 2 Samsung Android Home-Screen Widget
 * and exact native AlarmManager notifications.
 */
export async function GET(request: Request) {
  const token =
    request.headers.get("x-oneday-widget-token") ||
    new URL(request.url).searchParams.get("token");

  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Missing widget token." }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  const { data: settings } = await admin
    .from("user_profile_settings")
    .select(
      "widget_api_token, last_intention_text, midday_nudge_time, evening_nudge_time"
    )
    .eq("widget_api_token", token)
    .maybeSingle();

  if (!settings) {
    return NextResponse.json({ error: "Invalid widget token." }, { status: 403 });
  }

  const dateKey = getDateKeySAST();
  const [anchorRes, reviewRes] = await Promise.all([
    admin
      .from("daily_anchors")
      .select("pocket_anchor_text, pocket_anchor_source, daily_intention_text")
      .eq("practice_date", dateKey)
      .maybeSingle(),
    admin
      .from("daily_reviews")
      .select("id, outcome")
      .eq("practice_date", dateKey)
      .maybeSingle(),
  ]);

  const pocketAnchor = anchorRes.data?.pocket_anchor_text || null;
  const pocketSource = anchorRes.data?.pocket_anchor_source || null;
  const dailyIntention =
    anchorRes.data?.daily_intention_text || settings.last_intention_text || null;

  return NextResponse.json({
    dateKey,
    pocketAnchor,
    pocketSource,
    dailyIntention,
    reviewedToday: Boolean(reviewRes.data),
    reviewOutcome: reviewRes.data?.outcome || null,
    middayNudgeTime: settings.midday_nudge_time || "13:00",
    eveningNudgeTime: settings.evening_nudge_time || "20:00",
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
  });
}
