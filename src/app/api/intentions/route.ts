import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import type { IntentionItem } from "@/lib/types";

export const runtime = "nodejs";

function mapIntention(row: Record<string, any>): IntentionItem {
  return {
    id: row.id,
    text: row.text,
    sortOrder: Number(row.sort_order) || 0,
    isActive: row.is_active !== false,
    countWell: Number(row.count_well) || 0,
    countOk: Number(row.count_ok) || 0,
    countPoor: Number(row.count_poor) || 0,
  };
}

export async function GET() {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("intentions")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ intentions: (data || []).map(mapIntention) });
}

export async function POST(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { text?: string };
  const text = body.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "Intention text is required." }, { status: 400 });
  }

  const { data: existing } = await auth.supabase
    .from("intentions")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const id = `int_${Date.now().toString(36)}`;
  const sortOrder = (existing?.sort_order ?? -1) + 1;

  const { data, error } = await auth.supabase
    .from("intentions")
    .insert({ id, text, sort_order: sortOrder, is_active: true })
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || "Failed to add intention." }, { status: 500 });
  }

  return NextResponse.json({ intention: mapIntention(data) });
}

export async function PUT(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    text?: string;
    orderedIds?: string[];
  };

  if (Array.isArray(body.orderedIds)) {
    await Promise.all(
      body.orderedIds.map((id, i) =>
        auth.supabase.from("intentions").update({ sort_order: i }).eq("id", id)
      )
    );
    return NextResponse.json({ success: true });
  }

  if (body.id && body.text?.trim()) {
    const { data, error } = await auth.supabase
      .from("intentions")
      .update({ text: body.text.trim() })
      .eq("id", body.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: error?.message || "Could not update intention." }, { status: 500 });
    }
    return NextResponse.json({ intention: mapIntention(data) });
  }

  return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const auth = await requireOwner();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing intention id." }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from("intentions")
    .update({ is_active: false })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
