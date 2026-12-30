import { NextResponse } from "next/server";
import webpush from "web-push";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getDateKeySAST, getSASTHour } from "@/lib/sast";
import {
  cleanupExpiredDailyCaches,
  preloadDateContent,
  resolveOvernightPreloadDateKey,
} from "@/lib/daily-preload";

export const runtime = "nodejs";
export const maxDuration = 60;

function parseHour(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const h = parseInt(hhmm.split(":")[0], 10);
  return Number.isFinite(h) ? h : fallback;
}

/**
 * Twice-daily Vercel Cron endpoint (Africa/Johannesburg):
 * - 11:00 UTC (13:00 SAST): Midday Anchor nudge + cleanup old caches + ensure today is preloaded.
 * - 18:00 UTC (20:00 SAST): Evening Review nudge + cleanup old caches + preload TOMORROW
 *   (readings, context, "Not landing today?" angles, and Natural Voice audio) so 3 AM is instant.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  const dateKey = getDateKeySAST();
  const currentHour = getSASTHour();

  const { data: settings } = await admin
    .from("user_profile_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  // 1. Web Push nudges (never blocks cleanup/preload below)
  let nudgeResult: Record<string, unknown> = { skipped: true, reason: "Outside nudge window" };

  try {
    const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
    const vapidSubject =
      process.env.VAPID_SUBJECT || "mailto:johnnyamunda@gmail.com";

    if (!vapidPublic || !vapidPrivate) {
      nudgeResult = { skipped: true, reason: "VAPID keys not configured yet." };
    } else if (!settings) {
      nudgeResult = { skipped: true, reason: "No settings row yet." };
    } else {
      const middayHour = parseHour(settings.midday_nudge_time, 13);
      const eveningHour = parseHour(settings.evening_nudge_time, 20);
      const isMiddayWindow = currentHour === middayHour;
      const isEveningWindow = currentHour === eveningHour;

      if (!isMiddayWindow && !isEveningWindow) {
        nudgeResult = {
          skipped: true,
          dateKey,
          currentHour,
          middayHour,
          eveningHour,
        };
      } else {
        webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

        const [{ data: anchor }, { data: review }] = await Promise.all([
          admin
            .from("daily_anchors")
            .select("*")
            .eq("practice_date", dateKey)
            .maybeSingle(),
          admin
            .from("daily_reviews")
            .select("id")
            .eq("practice_date", dateKey)
            .maybeSingle(),
        ]);

        let title = "";
        let body = "";
        let url = "/";
        let stampField: "midday_nudge_sent_at" | "evening_nudge_sent_at" | null =
          null;

        if (isMiddayWindow && !anchor?.midday_nudge_sent_at) {
          const pocket = anchor?.pocket_anchor_text;
          const intention =
            anchor?.daily_intention_text || settings.last_intention_text;
          title = pocket ? "Today's Anchor" : "Daily Intention";
          body = pocket
            ? `"${pocket}"${intention ? ` — ${intention}` : ""}`
            : intention ||
              "Pause quietly for a breath and return to Christ in this moment.";
          url = "/";
          stampField = "midday_nudge_sent_at";
        } else if (isEveningWindow && !review && !anchor?.evening_nudge_sent_at) {
          title = "Evening Daily Review";
          body =
            "How did today's intention unfold? Tap to reflect for one quiet minute.";
          url = "/review";
          stampField = "evening_nudge_sent_at";
        }

        if (!stampField) {
          nudgeResult = { skipped: true, reason: "Already sent or reviewed today." };
        } else {
          const { data: subs } = await admin
            .from("push_subscriptions")
            .select("*")
            .eq("is_native_android", false);

          let sent = 0;
          for (const sub of subs || []) {
            try {
              await webpush.sendNotification(
                {
                  endpoint: sub.endpoint,
                  keys: { p256dh: sub.p256dh, auth: sub.auth },
                },
                JSON.stringify({
                  title,
                  body,
                  url,
                  tag: `oneday-${stampField}-${dateKey}`,
                })
              );
              sent += 1;
            } catch (err: unknown) {
              const status = (err as { statusCode?: number })?.statusCode;
              if (status === 404 || status === 410) {
                await admin.from("push_subscriptions").delete().eq("id", sub.id);
              }
            }
          }

          await admin.from("daily_anchors").upsert({
            practice_date: dateKey,
            [stampField]: new Date().toISOString(),
          });

          nudgeResult = { success: true, sent, type: stampField, dateKey };
        }
      }
    }
  } catch (err) {
    nudgeResult = {
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 2. End-of-day cleanup: clear yesterday and older ephemeral caches (readings, exegesis, angles, TTS)
  let cleanup: Record<string, unknown> = {};
  try {
    cleanup = await cleanupExpiredDailyCaches(admin, dateKey);
  } catch (err) {
    cleanup = { error: err instanceof Error ? err.message : String(err) };
  }

  // 3. Preload: evening cron warms TOMORROW text + first 2 voice clips;
  // midday cron ensures TODAY text is present without spending TTS quota.
  const isEveningWindow = currentHour >= 17;
  const preloadTargetDate = resolveOvernightPreloadDateKey(dateKey, currentHour);
  let preload: Record<string, unknown> = {};
  try {
    preload = (await preloadDateContent(admin, preloadTargetDate, {
      includeAudio: isEveningWindow,
      maxTtsPerRun: 2,
    })) as unknown as Record<string, unknown>;
  } catch (err) {
    preload = {
      dateKey: preloadTargetDate,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  return NextResponse.json({
    nudge: nudgeResult,
    cleanup,
    preload,
  });
}
