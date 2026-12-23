import { describe, expect, it } from "vitest";
import { addDaysToDateKey, getDateKeySAST, isSaturdaySAST, isSundaySAST, resolveAutoTheme } from "../sast";
import { calculateUnifiedStats } from "../stats";
import type { PracticeSessionRecord } from "../types";

function makeSession(date: string, mins = 45, status: "completed" | "backfilled" = "completed"): PracticeSessionRecord {
  return {
    id: `sess_${date}`,
    practiceDate: date,
    startedAt: `${date}T01:15:00.000Z`,
    endedAt: `${date}T02:00:00.000Z`,
    durationMinutes: mins,
    status,
    experience: "Peaceful",
    experienceNote: null,
    selectedIntentionText: null,
    pocketAnchorText: null,
  };
}

describe("SAST timezone helpers", () => {
  it("maps 01:30 UTC (03:30 SAST) to the same calendar day in Johannesburg", () => {
    const date = new Date("2026-12-22T01:30:00Z");
    expect(getDateKeySAST(date)).toBe("2026-12-22");
    expect(resolveAutoTheme(date)).toBe("dark");
  });

  it("switches Auto theme to light Warm Paper at 07:00 SAST and dark at 19:30 SAST", () => {
    expect(resolveAutoTheme(new Date("2026-12-22T05:00:00Z"))).toBe("light");
    expect(resolveAutoTheme(new Date("2026-12-22T17:30:00Z"))).toBe("dark");
  });

  it("accurately distinguishes Saturday and Sunday in SAST", () => {
    expect(isSaturdaySAST("2026-12-26")).toBe(true);
    expect(isSundaySAST("2026-12-26")).toBe(false);
    expect(isSundaySAST("2026-12-27")).toBe(true);
    expect(isSaturdaySAST("2026-12-22")).toBe(false);
    expect(isSundaySAST("2026-12-22")).toBe(false);
  });
});

describe("calculateUnifiedStats", () => {
  const legacy = {
    practices: 1624,
    minutes: 60000,
    minutesIsEstimate: true,
    streak: 1624,
    lastDate: "2026-10-08",
  };

  it("merges Hallow baseline and continuous OneDay logs into ONE unbroken streak", () => {
    const sessions: PracticeSessionRecord[] = [];
    let cursor = "2026-10-09";
    while (cursor <= "2026-12-07") {
      sessions.push(makeSession(cursor, 45));
      cursor = addDaysToDateKey(cursor, 1);
    }

    const stats = calculateUnifiedStats({
      todayKey: "2026-12-07",
      legacy,
      sessions,
      reviews: [],
      reflections: [],
    });

    // Oct 9 through Dec 7 inclusive = 60 days; 1624 + 60 = 1684 unbroken days
    expect(stats.loggedPracticesCount).toBe(60);
    expect(stats.totalPractices).toBe(1684);
    expect(stats.currentStreak).toBe(1684);
    expect(stats.totalMinutes).toBe(60000 + 60 * 45);
    expect(stats.legacy.minutesIsEstimate).toBe(true);
  });

  it("surfaces unlogged days between last logged session and today", () => {
    const stats = calculateUnifiedStats({
      todayKey: "2026-12-10",
      legacy,
      sessions: [makeSession("2026-10-09"), makeSession("2026-12-07")],
      reviews: [],
      reflections: [],
    });

    expect(stats.missingDatesSinceLast).toEqual([
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
    ]);
  });

  it("bridges backfilled sessions seamlessly into the unbroken streak", () => {
    const stats = calculateUnifiedStats({
      todayKey: "2026-10-11",
      legacy,
      sessions: [
        makeSession("2026-10-09", 40, "completed"),
        makeSession("2026-10-10", 40, "backfilled"),
        makeSession("2026-10-11", 40, "completed"),
      ],
      reviews: [],
      reflections: [],
    });

    expect(stats.currentStreak).toBe(1627);
    expect(stats.totalPractices).toBe(1627);
  });

  it("shows interrupted sessions in recentSessions without counting them in totals", () => {
    const interrupted: PracticeSessionRecord = {
      id: "sess_interrupted",
      practiceDate: "2026-10-10",
      startedAt: "2026-10-10T02:00:00.000Z",
      endedAt: "2026-10-10T02:09:00.000Z",
      durationMinutes: 9,
      status: "interrupted",
      experience: "Peaceful",
      experienceNote: null,
      selectedIntentionText: null,
      pocketAnchorText: null,
    };

    const stats = calculateUnifiedStats({
      todayKey: "2026-10-10",
      legacy,
      sessions: [makeSession("2026-10-09", 40, "completed"), interrupted],
      reviews: [],
      reflections: [],
    });

    expect(stats.currentStreak).toBe(1625);
    expect(stats.totalPractices).toBe(1625);
    expect(stats.totalMinutes).toBe(60040);
    expect(stats.recentSessions.map((s) => s.id)).toEqual([
      "sess_interrupted",
      "sess_2026-10-09",
    ]);
  });
});
