import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import { getOrCreateSettings } from "@/lib/settings-service";
import { calculateUnifiedStats } from "@/lib/stats";
import type {
  DailyReviewRecord,
  PracticeSessionRecord,
  ReflectionEntry,
} from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const todayKey = getDateKeySAST();
  const settings = await getOrCreateSettings(auth.supabase, auth.user.email!);

  const [sessRes, revRes, reflRes] = await Promise.all([
    auth.supabase
      .from("practice_sessions")
      .select("*")
      .order("practice_date", { ascending: false })
      .limit(1000),
    auth.supabase
      .from("daily_reviews")
      .select("*")
      .order("practice_date", { ascending: false })
      .limit(1000),
    auth.supabase
      .from("reflections")
      .select("*")
      .order("practice_date", { ascending: false })
      .limit(500),
  ]);

  const sessions: PracticeSessionRecord[] = (sessRes.data || []).map((r) => ({
    id: r.id,
    practiceDate: r.practice_date,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationMinutes: r.duration_minutes,
    status: r.status,
    experience: r.experience,
    experienceNote: r.experience_note,
    selectedIntentionText: r.selected_intention_text,
    pocketAnchorText: r.pocket_anchor_text,
  }));

  const reviews: DailyReviewRecord[] = (revRes.data || []).map((r) => ({
    id: r.id,
    practiceDate: r.practice_date,
    intentionId: r.intention_id,
    intentionText: r.intention_text,
    outcome: r.outcome,
    note: r.note,
    createdAt: r.created_at,
  }));

  const reflections: ReflectionEntry[] = (reflRes.data || []).map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    practiceDate: r.practice_date,
    readingRef: r.reading_ref || "Today's Reading",
    q1: r.q1 || "",
    q2: r.q2 || "",
    q3: r.q3 || "",
    selectedAngleCue: r.selected_angle_cue || null,
    updatedAt: r.updated_at,
  }));

  const stats = calculateUnifiedStats({
    todayKey,
    legacy: {
      practices: settings.legacyPractices,
      minutes: settings.legacyMinutes,
      minutesIsEstimate: settings.legacyMinutesIsEstimate,
      streak: settings.legacyStreak,
      lastDate: settings.legacyLastDate,
    },
    sessions,
    reviews,
    reflections,
  });

  return NextResponse.json(stats);
}
