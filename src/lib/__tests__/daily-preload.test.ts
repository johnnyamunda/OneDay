import { describe, expect, it } from "vitest";
import {
  buildTtsInputText,
  computeTtsCacheIdentity,
  isQuotaExhaustedError,
  isTransientGeminiError,
  PERMANENT_TTS_DATE_KEY,
  resolveOvernightPreloadDateKey,
  SERENITY_PRAYER_VOICE,
  TimeoutError,
  withTimeout,
} from "../daily-preload";
import { pcmToWavBuffer, validateWavSpeechIntegrity } from "../pcm-to-wav";
import { DEFAULT_PRAYERS } from "../types";

describe("buildTtsInputText", () => {
  it("trims cleanly without prepending spoken style instructions", () => {
    const raw = "  The Lord is my shepherd; there is nothing I shall want.\n  ";
    const result = buildTtsInputText(raw);
    expect(result).toBe(
      "The Lord is my shepherd; there is nothing I shall want."
    );
    expect(result).not.toMatch(/read the following/i);
    expect(result).not.toMatch(/liturgical/i);
  });
});

describe("computeTtsCacheIdentity", () => {
  it("produces deterministic keys for identical inputs", () => {
    const a = computeTtsCacheIdentity({
      dateKey: "2026-12-23",
      cacheKeyPrefix: "gospel",
      voiceName: "Charon",
      text: "The Lord is my shepherd.",
      readingTitle: "Gospel",
      isPatristic: false,
    });
    const b = computeTtsCacheIdentity({
      dateKey: "2026-12-23",
      cacheKeyPrefix: "gospel",
      voiceName: "Charon",
      text: "The Lord is my shepherd.",
      readingTitle: "Gospel",
      isPatristic: false,
    });
    expect(a.cacheKey).toBe(b.cacheKey);
    expect(a.storagePath).toBe(b.storagePath);
    expect(a.cacheKey.startsWith("2026-12-23_gospel_Charon_")).toBe(true);
    expect(a.storagePath.startsWith("2026-12-23/gospel-Charon-")).toBe(true);
  });

  it("produces distinct keys for different dates, voices, or prefixes", () => {
    const base = computeTtsCacheIdentity({
      dateKey: "2026-12-23",
      cacheKeyPrefix: "gospel",
      voiceName: "Charon",
      text: "In the beginning was the Word.",
    });
    const nextDay = computeTtsCacheIdentity({
      dateKey: "2026-12-24",
      cacheKeyPrefix: "gospel",
      voiceName: "Charon",
      text: "In the beginning was the Word.",
    });
    const otherVoice = computeTtsCacheIdentity({
      dateKey: "2026-12-23",
      cacheKeyPrefix: "gospel",
      voiceName: "Kore",
      text: "In the beginning was the Word.",
    });
    const otherPrefix = computeTtsCacheIdentity({
      dateKey: "2026-12-23",
      cacheKeyPrefix: "first_reading",
      voiceName: "Charon",
      text: "In the beginning was the Word.",
    });

    expect(base.cacheKey).not.toBe(nextDay.cacheKey);
    expect(base.cacheKey).not.toBe(otherVoice.cacheKey);
    expect(base.cacheKey).not.toBe(otherPrefix.cacheKey);
  });

  it("produces a permanent Serenity Prayer key exempt from daily cleanup", () => {
    const id = computeTtsCacheIdentity({
      dateKey: PERMANENT_TTS_DATE_KEY,
      cacheKeyPrefix: "serenity_prayer",
      voiceName: SERENITY_PRAYER_VOICE,
      text: DEFAULT_PRAYERS.serenity,
    });
    expect(id.cacheKey.startsWith("permanent_serenity_prayer_Charon_")).toBe(true);
    expect(id.storagePath.startsWith("permanent/serenity_prayer-Charon-")).toBe(true);
    expect(/^\d{4}-\d{2}-\d{2}_/.test(id.cacheKey)).toBe(false);
  });
});

describe("withTimeout", () => {
  it("resolves values before the deadline", async () => {
    const val = await withTimeout(Promise.resolve("ok"), 500, "Fast op");
    expect(val).toBe("ok");
  });

  it("rejects with TimeoutError when exceeded", async () => {
    const slow = new Promise<string>((resolve) =>
      setTimeout(() => resolve("late"), 200)
    );
    await expect(withTimeout(slow, 20, "Voice timed out")).rejects.toThrow(
      TimeoutError
    );
  });
});

describe("DEFAULT_PRAYERS.serenity", () => {
  it("contains the full Reinhold Niebuhr Serenity Prayer", () => {
    expect(DEFAULT_PRAYERS.serenity).toContain(
      "serenity to accept the things I cannot change"
    );
    expect(DEFAULT_PRAYERS.serenity).toContain("Living one day at a time");
    expect(DEFAULT_PRAYERS.serenity).toContain(
      "accepting hardship as a pathway to peace"
    );
    expect(DEFAULT_PRAYERS.serenity).toContain(
      "supremely happy with You forever in the next"
    );
    expect(DEFAULT_PRAYERS.serenity).toContain("Amen.");
  });
});

describe("isQuotaExhaustedError", () => {
  it("matches daily/rate quota failures", () => {
    expect(isQuotaExhaustedError(new Error("HTTP 429 Too Many Requests"))).toBe(
      true
    );
    expect(isQuotaExhaustedError(new Error("RESOURCE_EXHAUSTED"))).toBe(true);
    expect(
      isQuotaExhaustedError(
        new Error("GenerateRequestsPerDayPerProjectPerModel-FreeTier")
      )
    ).toBe(true);
    expect(isQuotaExhaustedError(new Error("quota exceeded"))).toBe(true);
  });

  it("ignores unrelated transient errors", () => {
    expect(isQuotaExhaustedError(new Error("503 Service Unavailable"))).toBe(
      false
    );
    expect(isQuotaExhaustedError(new TimeoutError("Timed out", 15000))).toBe(
      false
    );
  });
});

describe("isTransientGeminiError", () => {
  it("returns true for timeouts and temporary server/network errors", () => {
    expect(isTransientGeminiError(new TimeoutError("Timed out", 15000))).toBe(
      true
    );
    expect(isTransientGeminiError(new Error("503 UNAVAILABLE"))).toBe(true);
    expect(isTransientGeminiError(new Error("Model overloaded"))).toBe(true);
    expect(isTransientGeminiError(new Error("fetch failed"))).toBe(true);
    expect(isTransientGeminiError(new Error("ECONNRESET"))).toBe(true);
  });

  it("returns false for quota errors and non-transient failures", () => {
    expect(isTransientGeminiError(new Error("429 RESOURCE_EXHAUSTED"))).toBe(
      false
    );
    expect(isTransientGeminiError(new Error("Invalid API key"))).toBe(false);
    expect(isTransientGeminiError(new Error("Empty response from Gemini."))).toBe(
      false
    );
  });
});

describe("resolveOvernightPreloadDateKey", () => {
  it("targets tomorrow in evening SAST hours (20, 21, 23)", () => {
    expect(resolveOvernightPreloadDateKey("2026-12-30", 20)).toBe("2026-12-31");
    expect(resolveOvernightPreloadDateKey("2026-12-30", 21)).toBe("2026-12-31");
    expect(resolveOvernightPreloadDateKey("2026-12-30", 23)).toBe("2026-12-31");
  });

  it("targets same calendar day after midnight and midday (0, 1, 13)", () => {
    expect(resolveOvernightPreloadDateKey("2026-12-31", 0)).toBe("2026-12-31");
    expect(resolveOvernightPreloadDateKey("2026-12-31", 1)).toBe("2026-12-31");
    expect(resolveOvernightPreloadDateKey("2026-12-31", 13)).toBe("2026-12-31");
  });
});

function buildSyntheticWav(segments: Array<{ seconds: number; amp: number }>): Buffer {
  const sampleRate = 24000;
  const totalSamples = segments.reduce(
    (sum, s) => sum + Math.round(s.seconds * sampleRate),
    0
  );
  const pcm = Buffer.alloc(totalSamples * 2);
  let cursor = 0;
  for (const seg of segments) {
    const count = Math.round(seg.seconds * sampleRate);
    for (let i = 0; i < count; i++) {
      const value = i % 2 === 0 ? seg.amp : -seg.amp;
      pcm.writeInt16LE(value, cursor);
      cursor += 2;
    }
  }
  return pcmToWavBuffer(pcm, sampleRate, 1, 16);
}

describe("validateWavSpeechIntegrity", () => {
  it("accepts healthy speech WAV with no silence collapse", () => {
    const wav = buildSyntheticWav([{ seconds: 20, amp: 4000 }]);
    const res = validateWavSpeechIntegrity(wav);
    expect(res.ok).toBe(true);
    expect(res.trailingSilenceSec).toBe(0);
    expect(res.maxInternalSilenceSec).toBe(0);
  });

  it("rejects psalm-style trailing silence collapse (9s speech + 51s silence)", () => {
    const wav = buildSyntheticWav([
      { seconds: 9, amp: 4000 },
      { seconds: 51, amp: 40 },
    ]);
    const res = validateWavSpeechIntegrity(wav);
    expect(res.ok).toBe(false);
    expect(res.trailingSilenceSec).toBeGreaterThanOrEqual(50);
  });

  it("rejects gospel-style trailing silence collapse (80s speech + 40s silence)", () => {
    const wav = buildSyntheticWav([
      { seconds: 80, amp: 4000 },
      { seconds: 40, amp: 40 },
    ]);
    const res = validateWavSpeechIntegrity(wav);
    expect(res.ok).toBe(false);
    expect(res.trailingSilenceSec).toBeGreaterThanOrEqual(39);
  });

  it("rejects mid-reading sustained silence gap (10s speech + 15s silence + 10s speech)", () => {
    const wav = buildSyntheticWav([
      { seconds: 10, amp: 4000 },
      { seconds: 15, amp: 40 },
      { seconds: 10, amp: 4000 },
    ]);
    const res = validateWavSpeechIntegrity(wav);
    expect(res.ok).toBe(false);
    expect(res.maxInternalSilenceSec).toBeGreaterThanOrEqual(15);
  });

  it("rejects clips shorter than 2 seconds", () => {
    const wav = buildSyntheticWav([{ seconds: 1, amp: 4000 }]);
    const res = validateWavSpeechIntegrity(wav);
    expect(res.ok).toBe(false);
  });
});
