import {
  isSaturdaySAST,
  isSundaySAST,
  listDateKeysBetween,
} from "./sast";
import type {
  DailyReviewRecord,
  ExperienceRating,
  IntentionItem,
  PracticeSessionRecord,
  ReflectionEntry,
  ReviewOutcome,
} from "./types";

export const TARGET_USER_ID = "usr_95ea5265";
export const LEGACY_LAST_DATE = "2026-10-08";

export type SheetRows = string[][];

function rowsToObjects(rows: SheetRows): Record<string, string>[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map((h) => (h || "").trim());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] !== undefined && r[i] !== null ? String(r[i]).trim() : "";
    });
    return obj;
  });
}

/**
 * Normalizes pre-Nov-5 local SAST "HH:MM" strings and post-Nov-5 UTC ISO strings
 * into consistent ISO timestamptz strings.
 */
export function normalizeTimestamp(
  practiceDate: string,
  rawTime: string
): string | null {
  if (!rawTime) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(rawTime)) {
    const parsed = new Date(rawTime);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const hhmm = rawTime.match(/^(\d{1,2}):(\d{2})$/);
  if (hhmm && /^\d{4}-\d{2}-\d{2}$/.test(practiceDate)) {
    const h = hhmm[1].padStart(2, "0");
    const m = hhmm[2];
    // Pre-Nov-5 times were recorded in local Africa/Johannesburg (+02:00)
    const parsed = new Date(`${practiceDate}T${h}:${m}:00+02:00`);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

export interface NormalizedMigrationData {
  settings: {
    legacyPractices: number;
    legacyMinutes: number;
    legacyMinutesIsEstimate: boolean;
    legacyStreak: number;
    legacyLastDate: string;
    serenityPrayer?: string;
    personalPrayer?: string;
    jesusPrayer?: string;
    universalisUrl?: string;
    exegesisPrompt?: string;
  };
  intentions: IntentionItem[];
  sessions: PracticeSessionRecord[];
  reflections: ReflectionEntry[];
  reviews: DailyReviewRecord[];
  skippedCounts: {
    adminRows: number;
    oct8SetupRows: number;
    interruptedRows: number;
  };
}

/**
 * Parses all exported JSON arrays from "DayOne Database" into clean, typed OneDay v2 records.
 * - Filters out admin_1 test rows
 * - Excludes Oct 8 1-3 min setup runs (covered by Hallow carry-over through 2026-10-08)
 * - Joins MeditationExperience by sessionId
 * - Normalizes both HH:MM and UTC ISO timestamps
 * - Preserves Reflections even when sessionId is blank (after Nov 17)
 */
export function normalizeDayOneSheetExport(raw: {
  userSettings: SheetRows;
  appSettings: SheetRows;
  intentions: SheetRows;
  sessions: SheetRows;
  experience: SheetRows;
  reflections: SheetRows;
  reviews: SheetRows;
}): NormalizedMigrationData {
  const userSettingsRows = rowsToObjects(raw.userSettings);
  const appSettingsRows = rowsToObjects(raw.appSettings);
  const intentionRows = rowsToObjects(raw.intentions);
  const sessionRows = rowsToObjects(raw.sessions);
  const experienceRows = rowsToObjects(raw.experience);
  const reflectionRows = rowsToObjects(raw.reflections);
  const reviewRows = rowsToObjects(raw.reviews);

  const userRow =
    userSettingsRows.find((r) => r.userId === TARGET_USER_ID) || {};
  const appMap: Record<string, string> = {};
  for (const r of appSettingsRows) {
    if (r.settingKey) appMap[r.settingKey] = r.settingValue;
  }

  // Experience lookup by sessionId
  const expBySession = new Map<
    string,
    { experience: ExperienceRating; note: string }
  >();
  for (const r of experienceRows) {
    if (r.userId !== TARGET_USER_ID) continue;
    const rating = r.experience as ExperienceRating;
    if (r.sessionId && ["Peaceful", "Fine", "Struggle"].includes(rating)) {
      expBySession.set(r.sessionId, {
        experience: rating,
        note: r.note || "",
      });
    }
  }

  let adminRows = 0;
  let oct8SetupRows = 0;
  let interruptedRows = 0;

  const sessions: PracticeSessionRecord[] = [];
  const validSessionIds = new Set<string>();

  for (const r of sessionRows) {
    if (r.userId !== TARGET_USER_ID) {
      adminRows += 1;
      continue;
    }
    const date = r.date;
    const status = r.status;
    if (date <= LEGACY_LAST_DATE) {
      oct8SetupRows += 1;
      continue;
    }
    if (status !== "completed") {
      interruptedRows += 1;
      continue;
    }
    const exp = expBySession.get(r.sessionId);
    validSessionIds.add(r.sessionId);
    sessions.push({
      id: r.sessionId,
      practiceDate: date,
      startedAt: normalizeTimestamp(date, r.startTime),
      endedAt: normalizeTimestamp(date, r.endTime),
      durationMinutes: Math.max(1, parseInt(r.durationMinutes || "0", 10) || 1),
      status: "completed",
      experience: exp ? exp.experience : null,
      experienceNote: exp && exp.note ? exp.note : null,
      selectedIntentionText: null,
      pocketAnchorText: null,
    });
  }

  // Session lookup by date for linking post-Nov-17 reflections with blank sessionId
  const sessionIdByDate = new Map<string, string>();
  for (const s of sessions) {
    sessionIdByDate.set(s.practiceDate, s.id);
  }

  const reflections: ReflectionEntry[] = [];
  for (const r of reflectionRows) {
    if (r.userId !== TARGET_USER_ID) continue;
    if (r.date <= LEGACY_LAST_DATE) continue;

    let answers: Record<string, string> = {};
    try {
      answers = r.answersJson ? JSON.parse(r.answersJson) : {};
    } catch {
      answers = {};
    }

    const q1 = (answers.q1 || "").trim();
    const q2 = (answers.q2 || "").trim();
    const q3 = (answers.q3 || "").trim();
    if (!q1 && !q2 && !q3) continue;

    const linkedSessionId =
      r.sessionId && validSessionIds.has(r.sessionId)
        ? r.sessionId
        : sessionIdByDate.get(r.date) || null;

    reflections.push({
      id: r.reflectionId,
      sessionId: linkedSessionId,
      practiceDate: r.date,
      readingRef: r.readingRef || "Today's Reading",
      q1,
      q2,
      q3,
    });
  }

  const intentions: IntentionItem[] = intentionRows.map((r, idx) => ({
    id: r.intentionId,
    text: r.intentionText,
    sortOrder: idx,
    isActive: String(r.active).toUpperCase() !== "FALSE",
    countWell: parseInt(r.countWell || "0", 10) || 0,
    countOk: parseInt(r.countOk || "0", 10) || 0,
    countPoor: parseInt(r.countPoor || "0", 10) || 0,
  }));

  // Deduplicate reviews by practiceDate (keeping the last entry for a given date)
  const reviewByDate = new Map<string, DailyReviewRecord>();
  for (const r of reviewRows) {
    if (r.userId !== TARGET_USER_ID) continue;
    if (!["Well", "OK", "Poorly"].includes(r.outcome)) continue;
    reviewByDate.set(r.date, {
      id: r.reviewId,
      practiceDate: r.date,
      intentionId: r.intentionId || "custom",
      intentionText:
        r.intentionId && r.intentionId.startsWith("prompt_")
          ? intentions.find((i) => i.id === r.intentionId)?.text || null
          : "Custom daily intention",
      outcome: r.outcome as ReviewOutcome,
      note: r.note || null,
    });
  }

  return {
    settings: {
      legacyPractices: parseInt(userRow.legacyPractices || "1624", 10) || 1624,
      legacyMinutes: parseInt(userRow.legacyMinutes || "60000", 10) || 60000,
      legacyMinutesIsEstimate: true,
      legacyStreak: parseInt(userRow.legacyStreak || "1624", 10) || 1624,
      legacyLastDate: userRow.legacyLastDate || LEGACY_LAST_DATE,
      serenityPrayer: appMap.serenityPrayer || undefined,
      personalPrayer: appMap.personalPrayer || undefined,
      jesusPrayer: appMap.jesusPrayer || undefined,
      universalisUrl: appMap.universalisUrl || undefined,
      exegesisPrompt: appMap.exegesisPrompt || undefined,
    },
    intentions,
    sessions,
    reflections,
    reviews: Array.from(reviewByDate.values()),
    skippedCounts: { adminRows, oct8SetupRows, interruptedRows },
  };
}

/**
 * Generates backfilled PracticeSessionRecord entries matching John's real morning pattern:
 * - Weekdays: 03:15–04:00 SAST (45 min)
 * - Saturdays & Sundays: 03:45–04:40 SAST (55 min)
 */
export function buildBackfillSessions(
  fromDateInclusive: string,
  toDateInclusive: string
): PracticeSessionRecord[] {
  return listDateKeysBetween(fromDateInclusive, toDateInclusive).map((date) => {
    const isWeekend = isSaturdaySAST(date) || isSundaySAST(date);
    const startClock = isWeekend ? "03:45" : "03:15";
    const endClock = isWeekend ? "04:40" : "04:00";
    const durationMinutes = isWeekend ? 55 : 45;

    return {
      id: `backfill_${date}`,
      practiceDate: date,
      startedAt: normalizeTimestamp(date, startClock),
      endedAt: normalizeTimestamp(date, endClock),
      durationMinutes,
      status: "backfilled",
      experience: "Fine",
      experienceNote: "Backfilled (v1 logged out quietly after 7 Dec)",
      selectedIntentionText: null,
      pocketAnchorText: null,
    };
  });
}
