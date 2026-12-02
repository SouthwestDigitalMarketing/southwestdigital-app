/**
 * The speaking calendar feed Tom subscribes to in Zoho Calendar (Tom, 2026-12-02: "morning
 * line"). Talks are timed events; each day with follow-ups or talks gets one all-day line,
 * "Speaking: 3 follow-ups, 1 talk". Overdue follow-ups count on today's line.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { firmDateKey } from "@/lib/operations/schedule";
import { addDays, OPEN_STATUSES } from "./fields";

export const FEED_DAYS_AHEAD = 60;
const DEFAULT_TALK_MINUTES = 60;

export type FeedTalk = {
  id: string;
  organization: string;
  eventDate: Date;
  eventMinutes: number | null;
  venue: string | null;
  virtualLink: string | null;
  talkTitle: string | null;
  contactName: string | null;
};
export type FeedFollowUp = { status: string; nextFollowUp: string | null };

/** RFC 5545 text: escape \ ; , and newlines, then fold at 75 octets. */
function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + (start === 0 ? 75 : 74), bytes.length);
    // Never split a UTF-8 character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1;
    parts.push(bytes.subarray(start, end).toString("utf8"));
    start = end;
  }
  return parts.join("\r\n ");
}

const stamp = (at: Date) => at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const day = (key: string) => key.replace(/-/g, "");

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** The per-day lines from today through `daysAhead`; days with nothing get no line. */
export function morningLines(followUps: FeedFollowUp[], talks: Pick<FeedTalk, "eventDate">[], today: string, daysAhead = FEED_DAYS_AHEAD) {
  const last = addDays(today, daysAhead);
  const counts = new Map<string, { followUps: number; talks: number }>();
  const bump = (key: string, field: "followUps" | "talks") => {
    const entry = counts.get(key) ?? { followUps: 0, talks: 0 };
    entry[field] += 1;
    counts.set(key, entry);
  };
  for (const row of followUps) {
    if (!row.nextFollowUp || !(OPEN_STATUSES as readonly string[]).includes(row.status)) continue;
    const key = row.nextFollowUp < today ? today : row.nextFollowUp;
    if (key <= last) bump(key, "followUps");
  }
  for (const talk of talks) {
    const key = firmDateKey(talk.eventDate);
    if (key >= today && key <= last) bump(key, "talks");
  }
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, entry]) => ({
    date,
    summary: `Speaking: ${[entry.followUps ? plural(entry.followUps, "follow-up") : "", entry.talks ? plural(entry.talks, "talk") : ""].filter(Boolean).join(", ")}`,
  }));
}

export function buildSpeakingIcs(input: {
  brandName: string;
  appUrl: string;
  talks: FeedTalk[];
  followUps: FeedFollowUp[];
  now: Date;
}): string {
  const today = firmDateKey(input.now);
  const dtstamp = stamp(input.now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SWapp//Speaking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`${input.brandName} speaking`)}`,
    "X-WR-TIMEZONE:America/Chicago",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const line of morningLines(input.followUps, input.talks, today)) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:speaking-day-${line.date}@swapp`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${day(line.date)}`,
      `DTEND;VALUE=DATE:${day(addDays(line.date, 1))}`,
      `SUMMARY:${escapeText(line.summary)}`,
      `URL:${input.appUrl}/speaking`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  for (const talk of input.talks) {
    const end = new Date(talk.eventDate.getTime() + (talk.eventMinutes ?? DEFAULT_TALK_MINUTES) * 60_000);
    const where = talk.venue || talk.virtualLink;
    const description = [talk.talkTitle && `Talk: ${talk.talkTitle}`, talk.contactName && `Contact: ${talk.contactName}`, talk.virtualLink && `Join: ${talk.virtualLink}`, `${input.appUrl}/speaking/opportunities/${talk.id}`]
      .filter(Boolean).join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:speaking-talk-${talk.id}@swapp`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(talk.eventDate)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeText(`Speaking: ${talk.organization}`)}`,
      ...(where ? [`LOCATION:${escapeText(where)}`] : []),
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${input.appUrl}/speaking/opportunities/${talk.id}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/**
 * Feed link token: "<brandId>.<userId>.<version>.<mac>". The user is the one who made
 * the link; their access is re-checked on every fetch. A new link bumps the version.
 */
function mac(payload: string, secret: string) {
  return createHmac("sha256", secret).update(`speaking-feed:${payload}`).digest("base64url");
}

export function signFeedToken(brandId: string, userId: string, version: number, secret: string): string {
  const payload = [brandId, userId, String(version)].join(".");
  return `${payload}.${mac(payload, secret)}`;
}

export function readFeedToken(token: string, secret: string): { brandId: string; userId: string; version: number } | null {
  const parts = token.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^[A-Za-z0-9_-]{1,100}$/.test(part))) return null;
  const payload = parts.slice(0, 3).join(".");
  const given = Buffer.from(parts[3]);
  const expected = Buffer.from(mac(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const version = Number(parts[2]);
  if (!Number.isInteger(version) || version < 1) return null;
  return { brandId: parts[0], userId: parts[1], version };
}
