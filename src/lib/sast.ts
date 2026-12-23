export const SAST_TIMEZONE = "Africa/Johannesburg";

/**
 * Returns YYYY-MM-DD in Africa/Johannesburg (SAST, UTC+2).
 * Critical for 3:00-4:00 AM meditations (01:00-02:00 UTC) so the date never drifts to yesterday.
 */
export function getDateKeySAST(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

/**
 * Returns integer hour (0-23) in Africa/Johannesburg.
 */
export function getSASTHour(date: Date = new Date()): number {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: SAST_TIMEZONE,
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const parsed = parseInt(formatted, 10);
  return parsed === 24 ? 0 : parsed;
}

/**
 * Returns HH:MM (24h) in Africa/Johannesburg.
 */
export function getSASTTimeString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SAST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  let h = parts.find((p) => p.type === "hour")?.value ?? "00";
  if (h === "24") h = "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h}:${m}`;
}

/**
 * Returns 0 = Sunday, 1 = Monday, ..., 6 = Saturday in Africa/Johannesburg.
 */
export function getSASTDayOfWeek(dateKeyOrDate: string | Date = new Date()): number {
  const dateKey =
    typeof dateKeyOrDate === "string" ? dateKeyOrDate : getDateKeySAST(dateKeyOrDate);
  // Noon UTC avoids any boundary shift for any timezone offset near UTC+2.
  const d = new Date(`${dateKey}T12:00:00Z`);
  return d.getUTCDay();
}

export function isSaturdaySAST(dateKeyOrDate: string | Date = new Date()): boolean {
  return getSASTDayOfWeek(dateKeyOrDate) === 6;
}

export function isSundaySAST(dateKeyOrDate: string | Date = new Date()): boolean {
  return getSASTDayOfWeek(dateKeyOrDate) === 0;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatSASTDisplayDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(d);
}

export function formatShortDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/**
 * Resolves Auto theme in SAST: dark "Candlelight Ink" between 19:00 and 05:59 SAST,
 * warm "Liturgical Paper" between 06:00 and 18:59 SAST.
 */
export function resolveAutoTheme(date: Date = new Date()): "dark" | "light" {
  const hour = getSASTHour(date);
  return hour >= 19 || hour < 6 ? "dark" : "light";
}

/**
 * Returns YYYYMMDD string for Universalis URLs (e.g. /africa.safrica/20261222/mass.htm).
 */
export function toCompactDateKey(dateKey: string): string {
  return dateKey.replace(/-/g, "");
}

/**
 * Returns ISO week-of-year number for rotating Saturday spiritual readings.
 */
export function getWeekOfYear(dateKey: string): number {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - yearStart) / (7 * 24 * 3600 * 1000));
}

/**
 * Converts a Monday-start week offset for a given SAST dateKey.
 */
export function getMondayOfWeek(dateKey: string): string {
  const dow = getSASTDayOfWeek(dateKey);
  const offset = (dow + 6) % 7; // Monday=0, Sunday=6
  return addDaysToDateKey(dateKey, -offset);
}

/**
 * Generates an inclusive list of YYYY-MM-DD keys between start and end.
 */
export function listDateKeysBetween(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  if (startKey > endKey) return result;
  let cursor = startKey;
  while (cursor <= endKey && result.length < 366) {
    result.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
  }
  return result;
}
