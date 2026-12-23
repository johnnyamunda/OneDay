import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import { getOrCreateSettings } from "@/lib/settings-service";
import { calculateUnifiedStats } from "@/lib/stats";
import type {
  DailyReviewRecord,
  DailyState,
  PracticeSessionRecord,
  ReflectionEntry,
} from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const dateKey = getDateKeySAST();
  const settings = await getOrCreateSettings(auth.supabase, auth.user.email!);

  const [anchorRes, reflRes, revRes, sessRes] = await Promise.all([
    auth.supabase
      .from("daily_anchors")
      .select("*")
      .eq("practice_date", dateKey)
      .maybeSingle(),
    auth.supabase
      .from("reflections")
      .select("*")
      .eq("practice_date", dateKey)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    auth.supabase
      .from("daily_reviews")
      .select("*")
      .eq("practice_date", dateKey)
      .maybeSingle(),
    auth.supabase
      .from("practice_sessions")
      .select("id, practice_date, started_at, ended_at, duration_minutes, status, experience, experience_note, selected_intention_text, pocket_anchor_text")
      .order("practice_date", { ascending: false })
      .limit(400),
  ]);

  const anchorRow = anchorRes.data;
  const reflRow = reflRes.data;
  const revRow = revRes.data;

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

  const stats = calculateUnifiedStats({
    todayKey: dateKey,
    legacy: {
      practices: settings.legacyPractices,
      minutes: settings.legacyMinutes,
      minutesIsEstimate: settings.legacyMinutesIsEstimate,
      streak: settings.legacyStreak,
      lastDate: settings.legacyLastDate,
    },
    sessions,
    reviews: [],
    reflections: [],
  });

  const payload: DailyState = {
    dateKey,
    pocketAnchor: anchorRow?.pocket_anchor_text
      ? {
          text: anchorRow.pocket_anchor_text,
          source: anchorRow.pocket_anchor_source || "Scripture",
          date: dateKey,
        }
      : null,
    dailyIntentionId: anchorRow?.daily_intention_id || settings.lastIntentionId,
    dailyIntentionText:
      anchorRow?.daily_intention_text || settings.lastIntentionText,
    todayReflection: reflRow
      ? {
          id: reflRow.id,
          sessionId: reflRow.session_id,
          practiceDate: reflRow.practice_date,
          readingRef: reflRow.reading_ref || "Today's Reading",
          q1: reflRow.q1 || "",
          q2: reflRow.q2 || "",
          q3: reflRow.q3 || "",
          selectedAngleCue: reflRow.selected_angle_cue || null,
          updatedAt: reflRow.updated_at,
        }
      : {
          practiceDate: dateKey,
          readingRef: "Today's Reading",
          q1: "",
          q2: "",
          q3: "",
          selectedAngleCue: null,
        },
    todayReview: revRow
      ? ({
          id: revRow.id,
          practiceDate: revRow.practice_date,
          intentionId: revRow.intention_id,
          intentionText: revRow.intention_text,
          outcome: revRow.outcome,
          note: revRow.note,
          createdAt: revRow.created_at,
        } as DailyReviewRecord)
      : null,
    practicedToday: sessions.some(
      (s) =>
        s.practiceDate === dateKey &&
        (s.status === "completed" || s.status === "backfilled")
    ),
    currentStreak: stats.currentStreak,
  };

  return NextResponse.json(payload);
}

export async function PUT(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    dateKey?: string;
    pocketAnchor?: { text: string; source?: string } | null;
    dailyIntentionId?: string | null;
    dailyIntentionText?: string;
    reflection?: Partial<ReflectionEntry>;
  };

  const dateKey = body.dateKey?.trim() || getDateKeySAST();

  // Upsert daily anchor fields when provided
  if (
    body.pocketAnchor !== undefined ||
    body.dailyIntentionText !== undefined ||
    body.dailyIntentionId !== undefined
  ) {
    const { data: current } = await auth.supabase
      .from("daily_anchors")
      .select("*")
      .eq("practice_date", dateKey)
      .maybeSingle();

    const nextPocketText =
      body.pocketAnchor === undefined
        ? current?.pocket_anchor_text ?? null
        : body.pocketAnchor
          ? body.pocketAnchor.text.trim()
          : null;
    const nextPocketSource =
      body.pocketAnchor === undefined
        ? current?.pocket_anchor_source ?? null
        : body.pocketAnchor
          ? body.pocketAnchor.source || "Scripture"
          : null;
    const nextIntentionText =
      body.dailyIntentionText === undefined
        ? current?.daily_intention_text ?? null
        : body.dailyIntentionText;
    const nextIntentionId =
      body.dailyIntentionId === undefined
        ? current?.daily_intention_id ?? null
        : body.dailyIntentionId;

    await auth.supabase.from("daily_anchors").upsert({
      practice_date: dateKey,
      pocket_anchor_text: nextPocketText,
      pocket_anchor_source: nextPocketSource,
      daily_intention_id: nextIntentionId,
      daily_intention_text: nextIntentionText,
    });

    if (body.dailyIntentionText) {
      await auth.supabase
        .from("user_profile_settings")
        .update({
          last_intention_id: body.dailyIntentionId ?? null,
          last_intention_text: body.dailyIntentionText,
        })
        .eq("user_email", auth.user.email!);
    }
  }

  // Upsert reflection entry when provided
  if (body.reflection) {
    const r = body.reflection;
    const { data: existingRefl } = await auth.supabase
      .from("reflections")
      .select("id")
      .eq("practice_date", dateKey)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const reflId = existingRefl?.id || r.id || `refl_${dateKey}`;
    await auth.supabase.from("reflections").upsert({
      id: reflId,
      practice_date: dateKey,
      session_id: r.sessionId || null,
      reading_ref: r.readingRef || "Today's Reading",
      q1: r.q1 ?? "",
      q2: r.q2 ?? "",
      q3: r.q3 ?? "",
      selected_angle_cue: r.selectedAngleCue ?? null,
    });
  }

  return NextResponse.json({ success: true, dateKey });
}
