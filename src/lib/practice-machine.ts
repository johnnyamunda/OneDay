import type { ExperienceRating, PracticeDurations } from "./types";

export type PracticeStage =
  | "SETUP"
  | "STAGE1_SCRIPTURE"
  | "STAGE1_REFLECTION"
  | "STAGE2_SERENITY"
  | "STAGE2_PERSONAL"
  | "STAGE2_JESUS"
  | "STAGE3_FOCUSED"
  | "STAGE3_OPEN"
  | "STAGE4_INTENTION"
  | "STAGE5_SUMMARY";

export const DEFAULT_PRACTICE_DURATIONS: PracticeDurations = {
  scripture: 4,
  reflection: 2,
  prayer: 3,
  jesus: 1,
  focused: 15,
  open: 15,
};

export interface ActivePracticeSession {
  sessionId: string;
  practiceDate: string;
  startedAt: string;
  startTimestamp: number;
  stage: PracticeStage;
  durations: PracticeDurations;
  endedEarly: boolean;
  experience: ExperienceRating;
  experienceNote: string;
  personalPrayerNotes: string;
}

export function createPracticeSession(
  practiceDate: string,
  durations: Partial<PracticeDurations> = {},
  now: Date = new Date()
): ActivePracticeSession {
  return {
    sessionId: `sess_${now.getTime().toString(36)}`,
    practiceDate,
    startedAt: now.toISOString(),
    startTimestamp: now.getTime(),
    stage: "STAGE1_SCRIPTURE",
    durations: {
      scripture: durations.scripture ?? DEFAULT_PRACTICE_DURATIONS.scripture,
      reflection: durations.reflection ?? DEFAULT_PRACTICE_DURATIONS.reflection,
      prayer: durations.prayer ?? DEFAULT_PRACTICE_DURATIONS.prayer,
      jesus: durations.jesus ?? DEFAULT_PRACTICE_DURATIONS.jesus,
      focused: durations.focused ?? DEFAULT_PRACTICE_DURATIONS.focused,
      open: durations.open ?? DEFAULT_PRACTICE_DURATIONS.open,
    },
    endedEarly: false,
    experience: "Peaceful",
    experienceNote: "",
    personalPrayerNotes: "",
  };
}

export function getNextStage(current: PracticeStage): PracticeStage {
  switch (current) {
    case "SETUP":
      return "STAGE1_SCRIPTURE";
    case "STAGE1_SCRIPTURE":
      return "STAGE1_REFLECTION";
    case "STAGE1_REFLECTION":
      return "STAGE2_SERENITY";
    case "STAGE2_SERENITY":
      return "STAGE2_PERSONAL";
    case "STAGE2_PERSONAL":
      return "STAGE2_JESUS";
    case "STAGE2_JESUS":
      return "STAGE3_FOCUSED";
    case "STAGE3_FOCUSED":
      return "STAGE3_OPEN";
    case "STAGE3_OPEN":
      return "STAGE4_INTENTION";
    case "STAGE4_INTENTION":
      return "STAGE5_SUMMARY";
    case "STAGE5_SUMMARY":
    default:
      return "STAGE5_SUMMARY";
  }
}

export function getPreviousStage(current: PracticeStage): PracticeStage {
  switch (current) {
    case "STAGE1_REFLECTION":
      return "STAGE1_SCRIPTURE";
    case "STAGE2_PERSONAL":
      return "STAGE2_SERENITY";
    case "STAGE2_SERENITY":
      return "STAGE1_REFLECTION";
    case "STAGE2_JESUS":
      return "STAGE2_PERSONAL";
    default:
      return current;
  }
}

export function endSessionEarly(
  session: ActivePracticeSession
): ActivePracticeSession {
  return {
    ...session,
    endedEarly: true,
    stage: "STAGE5_SUMMARY",
  };
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function computeElapsedMinutes(
  startTimestamp: number,
  nowTimestamp: number = Date.now()
): number {
  return Math.max(1, Math.round((nowTimestamp - startTimestamp) / 60000));
}
