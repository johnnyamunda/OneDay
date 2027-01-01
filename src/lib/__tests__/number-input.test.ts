import { describe, expect, it } from "vitest";
import { resolveNumericBlur, sanitizeDigitsDraft } from "../number-input";

describe("sanitizeDigitsDraft", () => {
  it("allows backspacing from 15 to 1 to empty without snapping back", () => {
    expect(sanitizeDigitsDraft("15")).toEqual({ draft: "15", parsed: 15 });
    expect(sanitizeDigitsDraft("1")).toEqual({ draft: "1", parsed: 1 });
    expect(sanitizeDigitsDraft("")).toEqual({ draft: "", parsed: null });
  });

  it("strips non-digit characters while keeping numeric digits", () => {
    expect(sanitizeDigitsDraft("2a0")).toEqual({ draft: "20", parsed: 20 });
    expect(sanitizeDigitsDraft("abc")).toEqual({ draft: "", parsed: null });
  });
});

describe("resolveNumericBlur", () => {
  it("restores fallback when left empty", () => {
    expect(resolveNumericBlur("", 15, 1, 90)).toBe(15);
  });

  it("clamps below min and above max on blur", () => {
    expect(resolveNumericBlur("0", 15, 1, 90)).toBe(1);
    expect(resolveNumericBlur("120", 15, 1, 90)).toBe(90);
  });

  it("keeps valid values within range", () => {
    expect(resolveNumericBlur("25", 15, 1, 90)).toBe(25);
    expect(resolveNumericBlur("0", 0, 0)).toBe(0);
  });
});
