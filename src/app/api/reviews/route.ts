import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";
import type { ReviewOutcome } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    practiceDate?: string;
    intentionId?: string | null;
    intentionText?: string | null;
    outcome?: ReviewOutcome;
    note?: string | null;
  };

  const practiceDate = body.practiceDate?.trim() || getDateKeySAST();
  const outcome = body.outcome;
  if (!outcome || !["Well", "OK", "Poorly"].includes(outcome)) {
    return NextResponse.json(
      { error: "Select Well, OK, or Poorly." },
      { status: 400 }
    );
  }

  const reviewId = `rev_${practiceDate}`;
  const { error } = await auth.supabase.from("daily_reviews").upsert(
    {
      id: reviewId,
      practice_date: practiceDate,
      intention_id: body.intentionId || null,
      intention_text: body.intentionText || null,
      outcome,
      note: body.note?.trim() || null,
    },
    { onConflict: "practice_date" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Update intention outcome tally if linked
  if (body.intentionId) {
    const col =
      outcome === "Well"
        ? "count_well"
        : outcome === "OK"
          ? "count_ok"
          : "count_poor";
    const { data: intRow } = await auth.supabase
      .from("intentions")
      .select(col)
      .eq("id", body.intentionId)
      .maybeSingle();

    if (intRow) {
      const currentCount = Number((intRow as Record<string, any>)[col]) || 0;
      await auth.supabase
        .from("intentions")
        .update({ [col]: currentCount + 1 })
        .eq("id", body.intentionId);
    }
  }

  return NextResponse.json({ success: true, id: reviewId, practiceDate });
}
