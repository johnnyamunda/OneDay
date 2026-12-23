import { describe, expect, it } from "vitest";
import {
  buildBackfillSessions,
  normalizeDayOneSheetExport,
  normalizeTimestamp,
} from "../../src/lib/migration-parser";
import { addDaysToDateKey } from "../../src/lib/sast";
import { calculateUnifiedStats } from "../../src/lib/stats";
import type { PracticeSessionRecord } from "../../src/lib/types";

describe("DayOne sheet migration normalizer", () => {
  it("normalizes both local HH:MM and UTC ISO timestamps cleanly", () => {
    expect(normalizeTimestamp("2026-10-09", "03:00")).toBe("2026-10-09T01:00:00.000Z");
    expect(normalizeTimestamp("2026-11-05", "2026-11-05T01:17:30.092Z")).toBe(
      "2026-11-05T01:17:30.092Z"
    );
  });

  it("filters admin_1 and Oct 8 test runs and links blank-sessionId reflections by date", () => {
    const res = normalizeDayOneSheetExport({
      userSettings: [
        ["userId", "legacyPractices", "legacyMinutes", "legacyStreak", "legacyLastDate"],
        ["usr_95ea5265", "1624", "60000", "1624", "2026-10-08"],
      ],
      appSettings: [
        ["settingKey", "settingValue"],
        ["exegesisPrompt", "Custom prompt"],
      ],
      intentions: [
        ["intentionId", "userId", "intentionText", "active", "dateCreated", "countWell", "countOk", "countPoor"],
        ["prompt_1", "SYSTEM", "Pause and breathe", "TRUE", "2026-10-05", "1", "0", "0"],
      ],
      sessions: [
        ["sessionId", "userId", "date", "startTime", "endTime", "durationMinutes", "completedStage", "status"],
        ["s_admin", "admin_1", "2026-10-09", "07:00", "07:01", "1", "ALL", "completed"],
        ["s_oct8", "usr_95ea5265", "2026-10-08", "20:13", "20:15", "2", "ALL", "completed"],
        ["s_int", "usr_95ea5265", "2026-10-11", "03:39", "03:42", "3", "ALL", "interrupted"],
        ["s_ok", "usr_95ea5265", "2026-11-18", "2026-11-18T01:15:00.000Z", "2026-11-18T01:59:00.000Z", "44", "ALL", "completed"],
      ],
      experience: [
        ["id", "sessionId", "userId", "date", "experience", "note"],
        ["e1", "s_ok", "usr_95ea5265", "2026-11-18", "Peaceful", "Still morning"],
      ],
      reflections: [
        ["reflectionId", "sessionId", "userId", "date", "readingRef", "answersJson"],
        ["r_blank", "", "usr_95ea5265", "2026-11-18", "Today's Reading", '{"q1":"Parable","q2":"Stewardship","q3":"Serve"}'],
        ["r_empty", "s_ok", "usr_95ea5265", "2026-10-14", "Gospel", '{"q1":"","q2":"","q3":""}'],
      ],
      reviews: [
        ["reviewId", "userId", "date", "intentionId", "outcome", "note"],
        ["rv1", "admin_1", "2026-10-08", "p4", "Poorly", ""],
        ["rv2", "usr_95ea5265", "2026-11-18", "prompt_1", "Well", "Good"],
      ],
    });

    expect(res.skippedCounts).toEqual({
      adminRows: 1,
      oct8SetupRows: 1,
      interruptedRows: 1,
    });
    expect(res.sessions).toHaveLength(1);
    expect(res.sessions[0].experience).toBe("Peaceful");
    expect(res.reflections).toHaveLength(1);
    expect(res.reflections[0].sessionId).toBe("s_ok");
    expect(res.reviews).toHaveLength(1);
    expect(res.reviews[0].intentionText).toBe("Pause and breathe");
  });

  it("backfills Dec 8-22 matching weekday/weekend pattern to reach 1,699 unbroken days", () => {
    const backfilled = buildBackfillSessions("2026-12-08", "2026-12-22");
    expect(backfilled).toHaveLength(15);

    // 2026-12-08 is Tuesday (weekday -> 45m, 03:15 SAST = 01:15Z)
    expect(backfilled[0].practiceDate).toBe("2026-12-08");
    expect(backfilled[0].durationMinutes).toBe(45);
    expect(backfilled[0].startedAt).toBe("2026-12-08T01:15:00.000Z");

    // 2026-12-12 is Saturday (weekend -> 55m, 03:45 SAST = 01:45Z)
    const sat = backfilled.find((s) => s.practiceDate === "2026-12-12")!;
    expect(sat.durationMinutes).toBe(55);
    expect(sat.startedAt).toBe("2026-12-12T01:45:00.000Z");

    // 2026-12-13 is Sunday (weekend -> 55m)
    const sun = backfilled.find((s) => s.practiceDate === "2026-12-13")!;
    expect(sun.durationMinutes).toBe(55);

    // 60 logged days (Oct 9..Dec 7) + 15 backfilled (Dec 8..Dec 22) + 1624 Hallow = 1699 unbroken!
    const logged: PracticeSessionRecord[] = [];
    let cursor = "2026-10-09";
    while (cursor <= "2026-12-07") {
      logged.push({
        id: `sess_${cursor}`,
        practiceDate: cursor,
        startedAt: `${cursor}T01:15:00.000Z`,
        endedAt: `${cursor}T02:00:00.000Z`,
        durationMinutes: 45,
        status: "completed",
        experience: "Peaceful",
        experienceNote: null,
        selectedIntentionText: null,
        pocketAnchorText: null,
      });
      cursor = addDaysToDateKey(cursor, 1);
    }

    const stats = calculateUnifiedStats({
      todayKey: "2026-12-22",
      legacy: {
        practices: 1624,
        minutes: 60000,
        minutesIsEstimate: true,
        streak: 1624,
        lastDate: "2026-10-08",
      },
      sessions: [...logged, ...backfilled],
      reviews: [],
      reflections: [],
    });

    expect(stats.loggedPracticesCount).toBe(75);
    expect(stats.currentStreak).toBe(1699);
    expect(stats.totalPractices).toBe(1699);
    expect(stats.missingDatesSinceLast).toEqual([]);
  });
});
