/**
 * Client communications on the Run Sheet (Tom, 2026-12-31: "responding to client calls/sms/emails
 * should always be our firm's priority"). Racquel Hursh (AAA) called and texted on 12/30, her 12/21
 * texts and 12/27 email were unanswered, and a reply sat in Zoho Drafts; the Run Sheet only showed
 * the generic "Client messages answered" duty, so Tom never saw her.
 *
 * Every call, text, voicemail and email to or from a client's phones and emails is a ClientComm
 * (sent by tools/comms-watch on ripley). A client with anything unanswered gets ONE Urgent row,
 * worked out fresh on every load, so it clears by itself once something goes back to them.
 *
 * Pure: load.ts gathers the events and each client's phones and emails.
 */

import { encodeId, type RunItem } from "./build";

export type CommChannel = "call" | "voicemail" | "sms" | "email" | "draft" | "handled";
export const COMM_CHANNELS: readonly CommChannel[] = ["call", "voicemail", "sms", "email", "draft", "handled"];

export type CommEvent = {
  channel: string;
  direction: string;
  status: string;
  party: string;
  at: Date;
  preview: string;
  ref: string;
};

/** A client's phones (E.164) and emails (lowercase), each with the person's name where we know it. */
export type ClientParties = { client: string; key: string; parties: Map<string, string> };

/** "+1 (936) 520-1001", "936.520.1001" -> "+19365201001"; emails lowercased; anything else null. */
export function normalizeParty(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (value.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value.toLowerCase() : null;
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/**
 * Something went back to the client: a text or email from us, a call that connected either way,
 * or a "handled" mark (an answer we gave somewhere SWapp cannot see, e.g. in person).
 */
export function isReply(e: Pick<CommEvent, "channel" | "direction" | "status">): boolean {
  if (e.channel === "handled") return true;
  if (e.channel === "call") return e.status === "completed";
  return e.direction === "out" && (e.channel === "sms" || e.channel === "email");
}

/** A short text that closes a conversation: "Ok, thank you", "Will do and thank you", "👍". */
export function isAcknowledgment(text: string): boolean {
  const words = text.toLowerCase().replace(/[^a-z' ]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return /^\p{Extended_Pictographic}+$/u.test(text.replace(/\s/g, ""));
  const ACK = new Set(["ok", "okay", "k", "thanks", "thank", "you", "ty", "will", "do", "got", "it", "sounds", "good", "great", "perfect", "awesome", "yes", "sure", "and", "so", "much", "very", "appreciate", "i", "cool", "noted"]);
  return words.length <= 6 && !text.includes("?") && words.every((w) => ACK.has(w));
}

/**
 * The client reached out and is owed an answer: a text, an email, a voicemail, a missed call. A text
 * that only acknowledges ours ("Ok, thank you") is not.
 */
export function needsReply(e: Pick<CommEvent, "channel" | "direction" | "status" | "preview">): boolean {
  if (e.direction !== "in") return false;
  if (e.channel === "call") return e.status !== "completed";
  if (e.channel === "sms") return !isAcknowledgment(e.preview);
  return e.channel === "email" || e.channel === "voicemail";
}

export type OpenThread = {
  /** What the client sent since our last reply, oldest first. */
  waiting: CommEvent[];
  /** Replies we drafted after they reached out but have not sent. */
  drafts: CommEvent[];
  /** Calls we tried after they reached out that did not connect. */
  tries: CommEvent[];
  lastReply: CommEvent | null;
};

/** The client's unanswered messages since our last reply, or null when nothing is owed. */
export function openThread(events: CommEvent[]): OpenThread | null {
  const sorted = [...events].sort((a, b) => a.at.getTime() - b.at.getTime());
  let lastReply: CommEvent | null = null;
  for (const e of sorted) if (isReply(e)) lastReply = e;
  const after = lastReply ? sorted.filter((e) => e.at.getTime() > lastReply!.at.getTime()) : sorted;
  const waiting = after.filter(needsReply);
  if (!waiting.length) return null;
  const since = waiting[0].at.getTime();
  return {
    waiting,
    drafts: after.filter((e) => e.channel === "draft" && e.at.getTime() >= since),
    tries: after.filter((e) => e.channel === "call" && e.direction === "out"),
    lastReply,
  };
}

const TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
});
/** "12/30 11:59 AM", firm-local. */
export function when(at: Date): string {
  return TIME.format(at).replace(",", "");
}
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = (at: Date) => DAY.format(at);

const WHAT: Record<string, string> = { voicemail: "voicemail", sms: "text", email: "email", call: "missed call" };

/** "missed call 12/30 11:59 AM" */
export function describe(e: CommEvent): string {
  return `${WHAT[e.channel] ?? e.channel} ${when(e.at)}`;
}

/**
 * One Urgent row for a client who is waiting on us: the newest two things they sent in the title,
 * every one of them in the details, plus any unsent draft and calls we tried.
 */
export function commsRow(client: ClientParties, thread: OpenThread, today: string): RunItem {
  const people = [...new Set(thread.waiting.map((e) => client.parties.get(e.party)).filter((n): n is string => Boolean(n)))];
  const who = people.length ? people.join(" and ") : client.client;
  const newest = thread.waiting.slice(-2).reverse().map(describe);
  const more = thread.waiting.length - newest.length;
  const dueOn = dayKey(thread.waiting[0].at);
  const draft = thread.drafts.at(-1) ?? null;
  const title = `Reply to ${who} (${client.client}): ${newest.join(", ")}${more > 0 ? `, ${more} more since ${when(thread.waiting[0].at).split(" ")[0]}` : ""}${draft ? " · reply drafted, not sent" : ""}`;
  const lines = [
    `${who} is waiting on us. Nothing has gone back to ${client.client} since ${thread.lastReply ? when(thread.lastReply.at) : "we started tracking"}.`,
    "",
    ...thread.waiting.map((e) => `- ${describe(e)} from ${client.parties.get(e.party) ?? e.party}${e.preview ? `: "${e.preview}"` : ""}${e.ref ? ` (${e.ref})` : ""}`),
  ];
  if (thread.tries.length) lines.push("", ...thread.tries.map((e) => `- We called ${when(e.at)}, no answer (${e.ref || e.party})`));
  if (draft) lines.push("", `Reply drafted, not sent: ${draft.preview ? `"${draft.preview}" ` : ""}(${draft.ref}, ${when(draft.at)}). Needs your yes.`);
  lines.push("", "This row clears by itself once a text, email or connected call goes back to them. Answered some other way: `runsheet handled \"<client>\" --summary \"...\"`.");
  return {
    id: encodeId(`comms-${client.key}`),
    source: "comms",
    title,
    who: client.client,
    owner: "you",
    ownerDetail: draft ? "Draft ready: needs your yes" : "Tom",
    dueOn,
    state: dueOn < today ? "overdue" : "due",
    href: `/run-sheet/${encodeId(`comms-${client.key}`)}`,
    sourceHref: null,
    kind: "client-comms",
    pane: "clients",
    clients: [{ name: client.client, dueOn }],
    sop: null,
    trusted: false,
    priority: "urgent",
    since: dueOn,
    prioritySetBy: "rules",
    priorityReason: "A client is waiting on a reply: client calls, texts and emails come first.",
    priorityMoved: null,
    detail: lines.join("\n"),
    agent: null,
  };
}

/** Rows for every client who is owed an answer. `events` holds every client's events together. */
export function commsRows(clients: ClientParties[], events: CommEvent[], today: string): RunItem[] {
  const rows: RunItem[] = [];
  for (const client of clients) {
    const mine = events.filter((e) => client.parties.has(e.party) || e.party === `client:${client.key}`);
    const thread = openThread(mine);
    if (thread) rows.push(commsRow(client, thread, today));
  }
  return rows;
}
