import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { getDateKeySAST } from "@/lib/sast";

export const runtime = "nodejs";

function csvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const [sessRes, reflRes, revRes] = await Promise.all([
    auth.supabase
      .from("practice_sessions")
      .select("*")
      .order("practice_date", { ascending: false }),
    auth.supabase
      .from("reflections")
      .select("*")
      .order("practice_date", { ascending: false }),
    auth.supabase
      .from("daily_reviews")
      .select("*")
      .order("practice_date", { ascending: false }),
  ]);

  const reflByDate = new Map<string, Record<string, any>>();
  for (const r of reflRes.data || []) reflByDate.set(r.practice_date, r);

  const revByDate = new Map<string, Record<string, any>>();
  for (const r of revRes.data || []) revByDate.set(r.practice_date, r);

  const header = [
    "date",
    "status",
    "duration_minutes",
    "experience",
    "experience_note",
    "pocket_anchor",
    "daily_intention",
    "review_outcome",
    "review_note",
    "reflection_q1",
    "reflection_q2",
    "reflection_q3",
  ];

  const lines = [header.join(",")];
  for (const s of sessRes.data || []) {
    const refl = reflByDate.get(s.practice_date);
    const rev = revByDate.get(s.practice_date);
    lines.push(
      [
        s.practice_date,
        s.status,
        s.duration_minutes,
        s.experience,
        s.experience_note,
        s.pocket_anchor_text,
        s.selected_intention_text || rev?.intention_text,
        rev?.outcome,
        rev?.note,
        refl?.q1,
        refl?.q2,
        refl?.q3,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  const filename = `oneday-export-${getDateKeySAST()}.csv`;
  return new NextResponse(lines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
