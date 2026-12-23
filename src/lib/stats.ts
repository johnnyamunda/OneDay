import {
  addDaysToDateKey,
  getMondayOfWeek,
  listDateKeysBetween,
} from "./sast";
import type {
  DailyReviewRecord,
  ExperienceRating,
  PracticeSessionRecord,
  ReflectionEntry,
  ReviewOutcome,
  UnifiedStats,
} from "./types";

export interface LegacyBaseline {
  practices: number;
  minutes: number;
  minutesIsEstimate: boolean;
  streak: number;
  lastDate: string; // e.g. '2026-10-08'
}

/**
 * Computes ONE unified, unbroken streak and lifetime totals by seamlessly joining
 * the Hallow carry-over baseline (legacy_streak ending on legacy_last_date)
 * with continuous OneDay completed/backfilled sessions in Africa/Johannesburg.
 */
export function calculateUnifiedStats(params: {
  todayKey: string;
  legacy: LegacyBaseline;
  sessions: PracticeSessionRecord[];
  reviews: DailyReviewRecord[];
  reflections: ReflectionEntry[];
}): UnifiedStats {
  const { todayKey, legacy, sessions, reviews, reflections } = params;

  const countedSessions = sessions.filter(
    (s) => s.status === "completed" || s.status === "backfilled"
  );

  // Deduplicate completed dates for streak & "Days Still" count.
  const completedDateSet = new Set<string>(
    countedSessions.map((s) => s.practiceDate)
  );

  // Walk backward from today (or yesterday if today hasn't been logged yet).
  let currentStreak = 0;
  let cursor: string | null = completedDateSet.has(todayKey)
    ? todayKey
    : addDaysToDateKey(todayKey, -1);

  if (completedDateSet.has(cursor)) {
    while (cursor && completedDateSet.has(cursor)) {
      currentStreak += 1;
      const prev = addDaysToDateKey(cursor, -1);
      // Seamless bridge into Hallow carry-over baseline!
      if (legacy.lastDate && legacy.streak > 0 && prev === legacy.lastDate) {
        currentStreak += legacy.streak;
        cursor = null;
        break;
      }
      cursor = prev;
    }
  } else if (
    legacy.lastDate &&
    legacy.streak > 0 &&
    (legacy.lastDate === todayKey ||
      legacy.lastDate === addDaysToDateKey(todayKey, -1))
  ) {
    currentStreak = legacy.streak;
  }

  // Count distinct days strictly after legacy.lastDate so we never double-count Oct 8.
  const newUniqueDays = new Set<string>();
  let loggedMinutes = 0;
  for (const s of countedSessions) {
    if (!legacy.lastDate || s.practiceDate > legacy.lastDate) {
      newUniqueDays.add(s.practiceDate);
      loggedMinutes += Number(s.durationMinutes) || 0;
    }
  }

  const totalPractices = (Number(legacy.practices) || 0) + newUniqueDays.size;
  const totalMinutes = (Number(legacy.minutes) || 0) + loggedMinutes;

  // Week vs last week & Month vs last month (based on SAST Monday-start weeks)
  const thisMonday = getMondayOfWeek(todayKey);
  const lastMonday = addDaysToDateKey(thisMonday, -7);
  const lastSunday = addDaysToDateKey(thisMonday, -1);

  const thisMonthPrefix = todayKey.slice(0, 7);
  const prevMonthDate = new Date(`${thisMonthPrefix}-15T12:00:00Z`);
  prevMonthDate.setUTCMonth(prevMonthDate.getUTCMonth() - 1);
  const lastMonthPrefix = `${prevMonthDate.getUTCFullYear()}-${String(
    prevMonthDate.getUTCMonth() + 1
  ).padStart(2, "0")}`;

  let thisWeekMinutes = 0;
  let lastWeekMinutes = 0;
  let thisMonthMinutes = 0;
  let lastMonthMinutes = 0;

  const experienceCounts: Record<ExperienceRating, number> = {
    Peaceful: 0,
    Fine: 0,
    Struggle: 0,
  };

  for (const s of countedSessions) {
    const mins = Number(s.durationMinutes) || 0;
    if (s.practiceDate >= thisMonday && s.practiceDate <= todayKey) {
      thisWeekMinutes += mins;
    } else if (s.practiceDate >= lastMonday && s.practiceDate <= lastSunday) {
      lastWeekMinutes += mins;
    }

    if (s.practiceDate.startsWith(thisMonthPrefix)) {
      thisMonthMinutes += mins;
    } else if (s.practiceDate.startsWith(lastMonthPrefix)) {
      lastMonthMinutes += mins;
    }

    if (s.experience && s.experience in experienceCounts) {
      experienceCounts[s.experience] += 1;
    }
  }

  const reviewOutcomeCounts: Record<ReviewOutcome, number> = {
    Well: 0,
    OK: 0,
    Poorly: 0,
  };
  for (const r of reviews) {
    if (r.outcome && r.outcome in reviewOutcomeCounts) {
      reviewOutcomeCounts[r.outcome] += 1;
    }
  }

  // Find missing days between earliest logged date (or day after legacy) and today
  // so John can easily spot & backfill any gap (e.g. Dec 8 - Dec 22).
  let missingDatesSinceLast: string[] = [];
  if (countedSessions.length > 0 || legacy.lastDate) {
    const latestLogged = countedSessions.reduce(
      (max, s) => (s.practiceDate > max ? s.practiceDate : max),
      legacy.lastDate || ""
    );
    const scanStart = latestLogged
      ? addDaysToDateKey(latestLogged, 1)
      : todayKey;
    if (scanStart <= todayKey) {
      missingDatesSinceLast = listDateKeysBetween(scanStart, todayKey).filter(
        (d) => !completedDateSet.has(d)
      );
    }
  }

  const recentSessions = [...sessions]
    .sort((a, b) => {
      const dateCmp = b.practiceDate.localeCompare(a.practiceDate);
      if (dateCmp !== 0) return dateCmp;
      return (b.startedAt || "").localeCompare(a.startedAt || "");
    })
    .slice(0, 60);

  return {
    currentStreak,
    totalPractices,
    loggedPracticesCount: newUniqueDays.size,
    totalMinutes,
    loggedMinutes,
    legacy: {
      practices: legacy.practices,
      minutes: legacy.minutes,
      minutesIsEstimate: legacy.minutesIsEstimate,
      streak: legacy.streak,
      lastDate: legacy.lastDate,
    },
    thisWeekMinutes,
    lastWeekMinutes,
    thisMonthMinutes,
    lastMonthMinutes,
    experienceCounts,
    reviewOutcomeCounts,
    recentSessions,
    reflections: [...reflections].sort((a, b) =>
      b.practiceDate.localeCompare(a.practiceDate)
    ),
    missingDatesSinceLast,
  };
}
