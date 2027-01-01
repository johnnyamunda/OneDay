export function sanitizeDigitsDraft(raw: string): {
  draft: string;
  parsed: number | null;
} {
  const draft = raw.replace(/[^0-9]/g, "");
  if (!draft) return { draft: "", parsed: null };
  const parsed = parseInt(draft, 10);
  return { draft, parsed: Number.isNaN(parsed) ? null : parsed };
}

export function resolveNumericBlur(
  draft: string,
  fallback: number,
  min?: number,
  max?: number
): number {
  const { parsed } = sanitizeDigitsDraft(draft);
  let next = parsed === null ? fallback : parsed;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  return next;
}
