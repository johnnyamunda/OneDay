import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import type { ExperienceRating, SessionStatus } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    practiceDate?: string;
    startedAt?: string | null;
    endedAt?: string | null;
    durationMinutes?: number;
    status?: SessionStatus;
    experience?: ExperienceRating | null;
    experienceNote?: string | null;
    selectedIntentionId?: string | null;
    selectedIntentionText?: string | null;
    pocketAnchorText?: string | null;
    pocketAnchorSource?: string | null;
    reflection?: {
      readingRef?: string;
      q1?: string;
      q2?: string;
      q3?: string;
      selectedAngleCue?: string | null;
    };
  };

  const practiceDate = body.practiceDate?.trim() || getDateKeySAST();
  const durationMinutes = Math.max(1, Math.min(240, Number(body.durationMinutes) || 30));
  const status: SessionStatus =
    body.status === "backfilled" || body.status === "interrupted"
      ? body.status
      : "completed";
  const sessionId = body.id || `sess_${Date.now().toString(36)}`;

  const { error: sessErr } = await auth.supabase.from("practice_sessions").upsert({
    id: sessionId,
    practice_date: practiceDate,
    started_at: body.startedAt || new Date().toISOString(),
    ended_at: body.endedAt || new Date().toISOString(),
    duration_minutes: durationMinutes,
    status,
    experience: body.experience || null,
    experience_note: body.experienceNote?.trim() || null,
    selected_intention_text: body.selectedIntentionText?.trim() || null,
    pocket_anchor_text: body.pocketAnchorText?.trim() || null,
  });

  if (sessErr) {
    return NextResponse.json({ error: sessErr.message }, { status: 500 });
  }

  // Keep daily_anchors in sync immediately for Samsung phone & widget
  if (status === "completed") {
    const { data: existingAnchor } = await auth.supabase
      .from("daily_anchors")
      .select("*")
      .eq("practice_date", practiceDate)
      .maybeSingle();

    await auth.supabase.from("daily_anchors").upsert({
      practice_date: practiceDate,
      pocket_anchor_text:
        body.pocketAnchorText?.trim() || existingAnchor?.pocket_anchor_text || null,
      pocket_anchor_source:
        body.pocketAnchorSource?.trim() ||
        existingAnchor?.pocket_anchor_source ||
        null,
      daily_intention_id:
        body.selectedIntentionId || existingAnchor?.daily_intention_id || null,
      daily_intention_text:
        body.selectedIntentionText?.trim() ||
        existingAnchor?.daily_intention_text ||
        null,
    });

    if (body.selectedIntentionText?.trim()) {
      await auth.supabase
        .from("user_profile_settings")
        .update({
          last_intention_id: body.selectedIntentionId || null,
          last_intention_text: body.selectedIntentionText.trim(),
        })
        .eq("user_email", auth.user.email!);
    }
  }

  // Save/update reflection if provided and non-empty
  if (
    body.reflection &&
    (body.reflection.q1?.trim() ||
      body.reflection.q2?.trim() ||
      body.reflection.q3?.trim())
  ) {
    const { data: existingRefl } = await auth.supabase
      .from("reflections")
      .select("id")
      .eq("practice_date", practiceDate)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    await auth.supabase.from("reflections").upsert({
      id: existingRefl?.id || `refl_${practiceDate}`,
      session_id: sessionId,
      practice_date: practiceDate,
      reading_ref: body.reflection.readingRef || "Today's Reading",
      q1: body.reflection.q1?.trim() || "",
      q2: body.reflection.q2?.trim() || "",
      q3: body.reflection.q3?.trim() || "",
      selected_angle_cue: body.reflection.selectedAngleCue || null,
    });
  }

  return NextResponse.json({ success: true, id: sessionId, practiceDate });
}

export async function DELETE(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  let id = searchParams.get("id")?.trim() || "";
  if (!id) {
    const body = (await request.json().catch(() => ({}))) as { id?: string };
    id = body.id?.trim() || "";
  }

  if (!id) {
    return NextResponse.json({ error: "Missing session id." }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from("practice_sessions")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, id });
}
