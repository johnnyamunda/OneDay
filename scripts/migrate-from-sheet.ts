import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import {
  buildBackfillSessions,
  normalizeDayOneSheetExport,
  type NormalizedMigrationData,
  type SheetRows,
} from "../src/lib/migration-parser";
import { addDaysToDateKey } from "../src/lib/sast";

function loadJsonTab(dir: string, name: string): SheetRows {
  const filePath = path.join(dir, `${name}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing exported tab file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw) as SheetRows;
}

function sqlVal(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  const escaped = String(v).replace(/'/g, "''");
  return `'${escaped}'`;
}

function buildSeedSql(
  normalized: NormalizedMigrationData,
  email: string
): string {
  const lines: string[] = [
    "-- OneDay v2 History Seed (GENERATED FROM DayOne Database — DO NOT COMMIT!)",
    "-- Idempotent: safe to run multiple times in Supabase SQL Editor.",
    "begin;",
    "",
    "-- 1. User profile settings & Hallow carry-over baseline",
    `insert into public.user_profile_settings (`,
    `  user_email, focused_min, open_min,`,
    `  legacy_practices, legacy_minutes, legacy_minutes_is_estimate, legacy_streak, legacy_last_date,`,
    `  serenity_prayer, personal_prayer, jesus_prayer, universalis_url, exegesis_prompt`,
    `) values (`,
    `  ${sqlVal(email)}, 15, 15,`,
    `  ${sqlVal(normalized.settings.legacyPractices)}, ${sqlVal(normalized.settings.legacyMinutes)}, TRUE, ${sqlVal(normalized.settings.legacyStreak)}, ${sqlVal(normalized.settings.legacyLastDate)},`,
    `  ${sqlVal(normalized.settings.serenityPrayer)}, ${sqlVal(normalized.settings.personalPrayer)}, ${sqlVal(normalized.settings.jesusPrayer)}, ${sqlVal(normalized.settings.universalisUrl)}, ${sqlVal(normalized.settings.exegesisPrompt)}`,
    `) on conflict (user_email) do update set`,
    `  focused_min = excluded.focused_min,`,
    `  open_min = excluded.open_min,`,
    `  legacy_practices = excluded.legacy_practices,`,
    `  legacy_minutes = excluded.legacy_minutes,`,
    `  legacy_minutes_is_estimate = excluded.legacy_minutes_is_estimate,`,
    `  legacy_streak = excluded.legacy_streak,`,
    `  legacy_last_date = excluded.legacy_last_date,`,
    `  serenity_prayer = coalesce(excluded.serenity_prayer, public.user_profile_settings.serenity_prayer),`,
    `  personal_prayer = coalesce(excluded.personal_prayer, public.user_profile_settings.personal_prayer),`,
    `  jesus_prayer = coalesce(excluded.jesus_prayer, public.user_profile_settings.jesus_prayer),`,
    `  universalis_url = coalesce(excluded.universalis_url, public.user_profile_settings.universalis_url),`,
    `  exegesis_prompt = coalesce(excluded.exegesis_prompt, public.user_profile_settings.exegesis_prompt);`,
    "",
  ];

  if (normalized.intentions.length > 0) {
    lines.push("-- 2. Implementation Intentions");
    for (const i of normalized.intentions) {
      lines.push(
        `insert into public.intentions (id, text, sort_order, is_active, count_well, count_ok, count_poor) values (${sqlVal(i.id)}, ${sqlVal(i.text)}, ${sqlVal(i.sortOrder)}, ${sqlVal(i.isActive)}, ${sqlVal(i.countWell)}, ${sqlVal(i.countOk)}, ${sqlVal(i.countPoor)}) on conflict (id) do update set text = excluded.text, sort_order = excluded.sort_order, is_active = excluded.is_active;`
      );
    }
    lines.push("");
  }

  if (normalized.sessions.length > 0) {
    lines.push(`-- 3. Practice Sessions (${normalized.sessions.length} total)`);
    for (const s of normalized.sessions) {
      lines.push(
        `insert into public.practice_sessions (id, practice_date, started_at, ended_at, duration_minutes, status, experience, experience_note) values (${sqlVal(s.id)}, ${sqlVal(s.practiceDate)}, ${sqlVal(s.startedAt)}, ${sqlVal(s.endedAt)}, ${sqlVal(s.durationMinutes)}, ${sqlVal(s.status)}, ${sqlVal(s.experience)}, ${sqlVal(s.experienceNote)}) on conflict (id) do update set practice_date = excluded.practice_date, started_at = excluded.started_at, ended_at = excluded.ended_at, duration_minutes = excluded.duration_minutes, status = excluded.status, experience = excluded.experience, experience_note = excluded.experience_note;`
      );
    }
    lines.push("");
  }

  if (normalized.reflections.length > 0) {
    lines.push(`-- 4. Scripture Reflections (${normalized.reflections.length} total)`);
    for (const r of normalized.reflections) {
      lines.push(
        `insert into public.reflections (id, session_id, practice_date, reading_ref, q1, q2, q3) values (${sqlVal(r.id)}, ${sqlVal(r.sessionId || null)}, ${sqlVal(r.practiceDate)}, ${sqlVal(r.readingRef || "Today's Reading")}, ${sqlVal(r.q1)}, ${sqlVal(r.q2)}, ${sqlVal(r.q3)}) on conflict (id) do update set session_id = excluded.session_id, practice_date = excluded.practice_date, reading_ref = excluded.reading_ref, q1 = excluded.q1, q2 = excluded.q2, q3 = excluded.q3;`
      );
    }
    lines.push("");
  }

  if (normalized.reviews.length > 0) {
    lines.push(`-- 5. Daily Reviews (${normalized.reviews.length} total)`);
    for (const r of normalized.reviews) {
      lines.push(
        `insert into public.daily_reviews (id, practice_date, intention_id, intention_text, outcome, note) values (${sqlVal(r.id)}, ${sqlVal(r.practiceDate)}, ${sqlVal(r.intentionId)}, ${sqlVal(r.intentionText)}, ${sqlVal(r.outcome)}, ${sqlVal(r.note)}) on conflict (practice_date) do update set intention_id = excluded.intention_id, intention_text = excluded.intention_text, outcome = excluded.outcome, note = excluded.note;`
      );
    }
    lines.push("");
  }

  lines.push("commit;");
  lines.push("");
  return lines.join("\n");
}

function getFlagValue(args: string[], prefix: string): string | null {
  const inline = args.find((a) => a.startsWith(`${prefix}=`));
  if (inline) return inline.slice(prefix.length + 1);
  const idx = args.indexOf(prefix);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith("--")) {
    return args[idx + 1];
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const positional = args.filter(
    (a, idx) =>
      !a.startsWith("--") &&
      args[idx - 1] !== "--emit-sql" &&
      args[idx - 1] !== "--backfill-through"
  );
  const exportDir = positional[0] || path.join(process.cwd(), "migration-data");
  const dryRun = args.includes("--dry-run");
  const emitSqlPath = getFlagValue(args, "--emit-sql");
  const backfillThrough =
    getFlagValue(args, "--backfill-through") ||
    (args.includes("--backfill") ? "2026-12-22" : null);

  const normalized = normalizeDayOneSheetExport({
    userSettings: loadJsonTab(exportDir, "UserSettings"),
    appSettings: loadJsonTab(exportDir, "AppSettings"),
    intentions: loadJsonTab(exportDir, "ImplementationIntentions"),
    sessions: loadJsonTab(exportDir, "PracticeSessions"),
    experience: loadJsonTab(exportDir, "MeditationExperience"),
    reflections: loadJsonTab(exportDir, "Reflections"),
    reviews: loadJsonTab(exportDir, "DailyReviews"),
  });

  const loggedCount = normalized.sessions.length;
  let backfilledCount = 0;

  if (backfillThrough) {
    const existingDates = new Set(normalized.sessions.map((s) => s.practiceDate));
    const latestLogged = normalized.sessions.reduce(
      (max, s) => (s.practiceDate > max ? s.practiceDate : max),
      normalized.settings.legacyLastDate
    );
    const startDate = addDaysToDateKey(latestLogged, 1);
    if (startDate <= backfillThrough) {
      const additions = buildBackfillSessions(startDate, backfillThrough).filter(
        (s) => !existingDates.has(s.practiceDate)
      );
      normalized.sessions.push(...additions);
      backfilledCount = additions.length;
    }
  }

  const email = process.env.ALLOWED_USER_EMAIL || "johnnyamunda@gmail.com";

  console.log("=== DayOne Database Normalization Summary ===");
  console.log(
    "Legacy baseline:",
    normalized.settings.legacyPractices,
    "practices,",
    normalized.settings.legacyStreak,
    "streak through",
    normalized.settings.legacyLastDate,
    `(~${normalized.settings.legacyMinutes} est. min)`
  );
  console.log("Skipped rows:", normalized.skippedCounts);
  console.log("Logged sessions:", loggedCount);
  console.log("Backfilled sessions:", backfilledCount);
  console.log("Total sessions:", normalized.sessions.length);
  console.log("Clean reflections:", normalized.reflections.length);
  console.log("Clean intentions:", normalized.intentions.length);
  console.log("Clean reviews:", normalized.reviews.length);
  console.log(
    "Projected unbroken streak:",
    normalized.settings.legacyStreak + normalized.sessions.length
  );

  if (emitSqlPath) {
    const resolvedSqlPath = path.resolve(emitSqlPath);
    fs.mkdirSync(path.dirname(resolvedSqlPath), { recursive: true });
    fs.writeFileSync(resolvedSqlPath, buildSeedSql(normalized, email), "utf8");
    console.log("Wrote idempotent SQL seed:", resolvedSqlPath);
  }

  if (dryRun) {
    console.log("Dry run complete. No database writes performed.");
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running live migration."
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Settings & Hallow carry-over baseline
  const { error: settingsErr } = await supabase
    .from("user_profile_settings")
    .upsert(
      {
        user_email: email,
        focused_min: 15,
        open_min: 15,
        legacy_practices: normalized.settings.legacyPractices,
        legacy_minutes: normalized.settings.legacyMinutes,
        legacy_minutes_is_estimate: true,
        legacy_streak: normalized.settings.legacyStreak,
        legacy_last_date: normalized.settings.legacyLastDate,
        serenity_prayer: normalized.settings.serenityPrayer,
        personal_prayer: normalized.settings.personalPrayer,
        jesus_prayer: normalized.settings.jesusPrayer,
        universalis_url: normalized.settings.universalisUrl,
        exegesis_prompt: normalized.settings.exegesisPrompt,
      },
      { onConflict: "user_email" }
    );
  if (settingsErr) throw settingsErr;

  // 2. Intentions
  if (normalized.intentions.length > 0) {
    const { error } = await supabase.from("intentions").upsert(
      normalized.intentions.map((i) => ({
        id: i.id,
        text: i.text,
        sort_order: i.sortOrder,
        is_active: i.isActive,
        count_well: i.countWell,
        count_ok: i.countOk,
        count_poor: i.countPoor,
      })),
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  // 3. Sessions
  if (normalized.sessions.length > 0) {
    const { error } = await supabase.from("practice_sessions").upsert(
      normalized.sessions.map((s) => ({
        id: s.id,
        practice_date: s.practiceDate,
        started_at: s.startedAt,
        ended_at: s.endedAt,
        duration_minutes: s.durationMinutes,
        status: s.status,
        experience: s.experience,
        experience_note: s.experienceNote,
      })),
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  // 4. Reflections
  if (normalized.reflections.length > 0) {
    const { error } = await supabase.from("reflections").upsert(
      normalized.reflections.map((r) => ({
        id: r.id,
        session_id: r.sessionId || null,
        practice_date: r.practiceDate,
        reading_ref: r.readingRef || "Today's Reading",
        q1: r.q1,
        q2: r.q2,
        q3: r.q3,
      })),
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  // 5. Daily Reviews
  if (normalized.reviews.length > 0) {
    const { error } = await supabase.from("daily_reviews").upsert(
      normalized.reviews.map((r) => ({
        id: r.id,
        practice_date: r.practiceDate,
        intention_id: r.intentionId,
        intention_text: r.intentionText,
        outcome: r.outcome,
        note: r.note,
      })),
      { onConflict: "practice_date" }
    );
    if (error) throw error;
  }

  console.log("Migration completed cleanly!");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
