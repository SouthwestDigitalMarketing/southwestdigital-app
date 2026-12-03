import { daysLate } from "@/lib/speaking/fields";

const ZONE = "America/Chicago";

/** "Tue, Dec 9, 12:00 PM" in Central time. */
export function talkTime(at: Date | string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: ZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
}

/** "Tue, Dec 9" for a firm-local day key. */
export function dayLabel(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "2026-12-09T12:00" in Central, for a datetime-local input. */
export function localInputValue(at: Date | string | null): string {
  if (!at) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** "Due today", "3 days late" or "Due Mon, Dec 8": when the next step is due, apart from the step itself. */
export function dueText(nextFollowUp: string | null, today: string): { text: string; late: boolean } | null {
  if (!nextFollowUp) return null;
  if (nextFollowUp > today) return { text: `Due ${dayLabel(nextFollowUp)}`, late: false };
  if (nextFollowUp === today) return { text: "Due today", late: false };
  const days = daysLate(nextFollowUp, today);
  return { text: `${days} day${days === 1 ? "" : "s"} late`, late: true };
}

/** Speaking calls go out on the Real Estate Bookkeeper Quo line (Tom, 2026-12-03). */
const QUO_FROM = "8882708119";

/** Quo's own deep link: opens the Quo app and dials from our line (mobile only). */
export function quoDialLink(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const number = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return number.length === 10 ? `openphone://dial?number=${number}&from=${QUO_FROM}&action=call` : null;
}

// Shared classes; kept out of the client module so server pages get plain strings.
export const button = "ui-action-secondary ui-focus-ring min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50";
export const primary = "ui-action-primary ui-focus-ring min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50";
export const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
