"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ALLOWED_EMAIL_DEFAULT } from "@/lib/types";

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/";
  const safeNext = next.startsWith("/") ? next : "/";
  const errCode = params.get("error");

  const [email, setEmail] = useState(ALLOWED_EMAIL_DEFAULT);
  const [otpCode, setOtpCode] = useState("");
  const [linkSent, setLinkSent] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSendMagicLink = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = email.trim().toLowerCase();
    if (!target) return;

    setSendingEmail(true);
    setLocalError(null);
    try {
      const supabase = createClient();
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOtp({
        email: target,
        options: {
          emailRedirectTo,
          shouldCreateUser: true,
        },
      });
      if (error) {
        setLocalError(error.message);
      } else {
        setLinkSent(true);
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not send sign-in link."
      );
    } finally {
      setSendingEmail(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = otpCode.trim();
    if (!token) return;

    setVerifyingCode(true);
    setLocalError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token,
        type: "email",
      });
      if (error || !data.user) {
        setLocalError(error?.message || "Invalid or expired code.");
        return;
      }
      if (data.user.email?.toLowerCase() !== ALLOWED_EMAIL_DEFAULT.toLowerCase()) {
        await supabase.auth.signOut();
        setLocalError("That email is not permitted here.");
        return;
      }
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not verify sign-in code."
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setLocalError(null);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        setLocalError(error.message);
        setLoadingGoogle(false);
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not start Google sign-in."
      );
      setLoadingGoogle(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-5 py-10">
      <div className="surface-card w-full max-w-sm space-y-6 py-9">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-full mx-auto bg-[var(--accent)]/90 mb-4" />
          <h1 className="font-serif-book text-3xl font-medium tracking-wide">
            OneDay
          </h1>
          <p className="text-sm text-[var(--muted)]">
            A quiet personal space for Scripture, prayer, stillness, and one lived intention.
          </p>
        </div>

        {errCode === "unauthorized" && (
          <p className="text-xs text-[var(--danger)] bg-[var(--surface-soft)] rounded-xl p-3 text-center">
            That account is not permitted here. Please sign in with the owner account.
          </p>
        )}
        {errCode === "auth_failed" && (
          <p className="text-xs text-[var(--danger)] bg-[var(--surface-soft)] rounded-xl p-3 text-center">
            Sign-in link did not complete or expired. Request a fresh link below.
          </p>
        )}
        {localError && (
          <p className="text-xs text-[var(--danger)] bg-[var(--surface-soft)] rounded-xl p-3 text-center">
            {localError}
          </p>
        )}

        {!linkSent ? (
          <form onSubmit={handleSendMagicLink} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-xs text-[var(--muted)]"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                className="input-field text-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={sendingEmail}
              className="btn-primary"
            >
              <Mail className="w-4 h-4" />
              <span>
                {sendingEmail
                  ? "Sending sign-in link..."
                  : "Send sign-in link to email"}
              </span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-dim)] p-4 text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                <Check className="w-4 h-4" />
                Sign-in link sent
              </div>
              <p className="text-xs text-[var(--text)] leading-relaxed">
                Check <strong>{email}</strong> and tap the link to enter OneDay, or paste the 6-digit code if your email includes one.
              </p>
            </div>

            <form onSubmit={handleVerifyCode} className="space-y-2.5">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Optional 6-digit code"
                className="input-field text-sm text-center tracking-widest tabular-nums"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
              />
              <button
                type="submit"
                disabled={verifyingCode || !otpCode.trim()}
                className="btn-primary"
              >
                {verifyingCode ? "Verifying..." : "Verify code"}
              </button>
            </form>

            <button
              type="button"
              onClick={() => handleSendMagicLink()}
              disabled={sendingEmail}
              className="btn-quiet w-full text-xs"
            >
              {sendingEmail ? "Resending..." : "Resend sign-in link"}
            </button>
          </div>
        )}

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-[var(--border)]" />
          <span className="mx-3 text-[11px] text-[var(--muted)]">or</span>
          <div className="flex-grow border-t border-[var(--border)]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loadingGoogle}
          className="btn-secondary w-full justify-center text-sm"
        >
          {loadingGoogle ? "Opening Google sign-in..." : "Continue with Google"}
        </button>

        <p className="text-[11px] text-[var(--muted)] text-center">
          Private single-user companion · Africa/Johannesburg
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
