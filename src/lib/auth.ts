import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "./supabase/server";
import { ALLOWED_EMAIL_DEFAULT } from "./types";

export function getAllowedEmail(): string {
  return (process.env.ALLOWED_USER_EMAIL || ALLOWED_EMAIL_DEFAULT).toLowerCase();
}

export async function requireOwner() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Please sign in." }, { status: 401 }),
    };
  }

  if (user.email.toLowerCase() !== getAllowedEmail()) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "This personal app is restricted to its owner." },
        { status: 403 }
      ),
    };
  }

  return { ok: true as const, user, supabase };
}
