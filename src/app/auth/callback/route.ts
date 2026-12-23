import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAllowedEmail } from "@/lib/auth";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") || "/";
  const safeNext = next.startsWith("/") ? next : "/";

  const supabase = await createServerSupabaseClient();
  let authError: Error | null = null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authError = error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    authError = error;
  } else {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  if (!authError) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.email?.toLowerCase() === getAllowedEmail()) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }

    // Reject any email other than the single owner
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=unauthorized`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
