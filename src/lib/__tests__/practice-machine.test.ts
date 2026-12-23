import { describe, expect, it } from "vitest";
import {
  createPracticeSession,
  DEFAULT_PRACTICE_DURATIONS,
  endSessionEarly,
  formatClock,
  getNextStage,
  getPreviousStage,
} from "../practice-machine";

describe("Practice state machine", () => {
  it("defaults Stage 3 to 15 min Focused Attention and 15 min Open Awareness", () => {
    expect(DEFAULT_PRACTICE_DURATIONS.focused).toBe(15);
    expect(DEFAULT_PRACTICE_DURATIONS.open).toBe(15);
    const s = createPracticeSession("2026-12-22");
    expect(s.durations.focused).toBe(15);
    expect(s.durations.open).toBe(15);
    expect(s.stage).toBe("STAGE1_SCRIPTURE");
  });

  it("walks cleanly through every stage including Jesus Prayer auto-advance", () => {
    expect(getNextStage("STAGE1_SCRIPTURE")).toBe("STAGE1_REFLECTION");
    expect(getNextStage("STAGE1_REFLECTION")).toBe("STAGE2_SERENITY");
    expect(getNextStage("STAGE2_SERENITY")).toBe("STAGE2_PERSONAL");
    expect(getNextStage("STAGE2_PERSONAL")).toBe("STAGE2_JESUS");
    expect(getNextStage("STAGE2_JESUS")).toBe("STAGE3_FOCUSED");
    expect(getNextStage("STAGE3_FOCUSED")).toBe("STAGE3_OPEN");
    expect(getNextStage("STAGE3_OPEN")).toBe("STAGE4_INTENTION");
    expect(getNextStage("STAGE4_INTENTION")).toBe("STAGE5_SUMMARY");
    expect(getPreviousStage("STAGE2_JESUS")).toBe("STAGE2_PERSONAL");
  });

  it("marks early exits and formats clocks", () => {
    const s = endSessionEarly(createPracticeSession("2026-12-22"));
    expect(s.endedEarly).toBe(true);
    expect(s.stage).toBe("STAGE5_SUMMARY");
    expect(formatClock(900)).toBe("15:00");
    expect(formatClock(65)).toBe("01:05");
  });
});
