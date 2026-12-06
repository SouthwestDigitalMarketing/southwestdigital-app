/**
 * The 100-talk counter (Tom, 2026-12-06: the goal is 100 speaking engagements to real estate investors). Read from the
 * Speaking pages' own records, never typed in: a talk counts as delivered when its group has a "spoke" activity.
 * Outreach, bookings and talks given stay separate numbers (brief section 12).
 *
 * Open (Tom to decide): what qualifies (online talks, repeat groups, audience size). Until then every "spoke" counts.
 */

export const TALK_GOAL = 100;

export type TalkCounts = {
  /** "spoke" activities: talks actually given. */
  delivered: number;
  /** Booked with a date still ahead. */
  booked: number;
  /** Groups we are talking to (contacted or in conversation), not booked yet. */
  talking: number;
};

type Row = { status: string; eventDate: Date | null };

export function summarizeTalks(rows: Row[], spoke: number, now = new Date()): TalkCounts {
  return {
    delivered: spoke,
    booked: rows.filter((row) => row.status === "booked" && row.eventDate !== null && row.eventDate >= now).length,
    talking: rows.filter((row) => row.status === "contacted" || row.status === "talking").length,
  };
}
