/**
 * A discount deadline can be a whole day ("2026-12-19": the offer runs to the end of
 * that day) or an exact time, given in Conroe time ("2026-12-18" at "17:00"; Tom,
 * 2026-12-14: "end the discount on friday at 5:00pm").
 *
 * No schema change: a timed deadline is stored in BrandDiscount.deadlineDate as the
 * exact instant. A date-only deadline is stored at midnight (UTC midnight when saved on
 * Vercel, Central midnight when saved on a dev box), so a stored instant whose time is
 * midnight in either zone reads as date-only.
 */
export const DEADLINE_TIME_ZONE = "America/Chicago";

function zoneParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DEADLINE_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(value);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** The instant of a Conroe wall-clock date and time ("2026-12-18", "17:00"). */
export function centralInstant(date: string, time: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) return null;
  const [year, month, day] = dateMatch.slice(1).map(Number);
  const [hour, minute] = timeMatch.slice(1).map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  // Offset of Chicago at about that moment, corrected once for a DST edge.
  let guess = wallAsUtc;
  for (let i = 0; i < 2; i += 1) {
    const p = zoneParts(new Date(guess));
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += wallAsUtc - shown;
  }
  return new Date(guess);
}

/** True when a stored deadline is an exact time, not a whole day. */
export function isTimedDeadline(value: Date): boolean {
  const utcMidnight =
    value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0 && value.getUTCMilliseconds() === 0;
  if (utcMidnight) return false;
  const p = zoneParts(value);
  return !(p.hour === 0 && p.minute === 0 && p.second === 0 && value.getUTCMilliseconds() === 0);
}

/** "HH:MM" in Conroe time for a timed deadline, "" for a date-only one. */
export function deadlineTimeOf(value: Date | null): string {
  if (!value || !isTimedDeadline(value)) return "";
  const p = zoneParts(value);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" of a stored deadline: the Conroe date when timed, else the stored day. */
export function deadlineDateOf(value: Date): string {
  if (!isTimedDeadline(value)) return value.toISOString().slice(0, 10);
  const p = zoneParts(value);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The value the urgency config carries: a full ISO instant when timed, else "YYYY-MM-DD". */
export function deadlineConfigValue(value: Date | string | null): string {
  if (value instanceof Date) return isTimedDeadline(value) ? value.toISOString() : value.toISOString().slice(0, 10);
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (value.length > 10 && !Number.isNaN(parsed.getTime())) return deadlineConfigValue(parsed);
    return value.slice(0, 10);
  }
  return "";
}
