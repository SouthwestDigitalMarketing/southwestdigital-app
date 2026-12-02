/**
 * Donna's opportunities.csv → opportunity rows. Column names are swapp-fields.md's
 * snake_case; camelCase works too. Free-text formats are mapped (fields.normalizeFormat)
 * and the original wording kept in notes, as are columns we do not know.
 */
import {
  normalizeCategory, normalizeChannel, normalizeFormat, normalizeStatus, opportunitySchema,
  parseDay, parseEventDate, checkOpportunity, type OpportunityInput,
} from "./fields";

export const MAX_IMPORT_ROWS = 2_000;

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

const COLUMNS: Record<string, string> = {
  id: "id", organization: "organization", category: "category", format: "format", city: "city",
  meeting_cadence: "meetingCadence", meeting_day_time: "meetingDayTime", venue: "venue",
  virtual_link: "virtualLink", audience: "audience", audience_size: "audienceSize",
  how_they_book: "howTheyBook", contact_name: "contactName", contact_email: "contactEmail",
  contact_phone: "contactPhone", contact_form_url: "contactFormUrl", source_url: "sourceUrl",
  channel: "channel", status: "status", priority: "priority", talk_title: "talkTitle",
  event_date: "eventDate", event_minutes: "eventMinutes", last_contact_at: "lastContactAt",
  next_follow_up: "nextFollowUp", next_action: "nextAction", follow_up_count: "followUpCount",
  lead_source: "leadSource", leads_generated: "leadsGenerated", clients_won: "clientsWon", notes: "notes",
};
const IGNORED = new Set(["created_at", "updated_at"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function key(header: string): string {
  const snake = header.trim().replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().replace(/[\s-]+/g, "_");
  return snake;
}

export type ImportRow = { line: number; id: string | null; input: OpportunityInput };
export type ImportProblem = { line: number; organization: string; error: string };

/** Every row checked; good rows ready to save, bad rows with the reason (nothing saved for them). */
export function readOpportunityCsv(text: string): { rows: ImportRow[]; problems: ImportProblem[] } {
  const table = parseCsv(text);
  if (table.length < 2) throw new Error("The CSV needs a header row and at least one row.");
  if (table.length - 1 > MAX_IMPORT_ROWS) throw new Error(`Import up to ${MAX_IMPORT_ROWS} rows at a time.`);
  const headers = table[0].map(key);
  if (!headers.includes("organization")) throw new Error("The CSV needs an organization column.");
  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const raw: Record<string, string> = {};
    const extra: string[] = [];
    headers.forEach((header, column) => {
      const value = (cells[column] ?? "").trim();
      if (!value || IGNORED.has(header)) return;
      if (COLUMNS[header]) raw[COLUMNS[header]] = value;
      else extra.push(`${table[0][column].trim()}: ${value}`);
    });
    const result = toInput(raw, extra);
    if ("error" in result) problems.push({ line, organization: raw.organization ?? "", error: result.error });
    else rows.push({ line, id: raw.id && UUID.test(raw.id) ? raw.id.toLowerCase() : null, input: result.input });
  });
  return { rows, problems };
}

/** Research placeholders that mean "nothing here". */
const PLACEHOLDER = /^(not published|not listed|not found|unknown|none|n\/?a|tbd|-+|—)$/i;
const EMAIL_IN_TEXT = /[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[A-Za-z]{2,}/;
const URL_IN_TEXT = /https?:\/\/[^\s<>"')]+/i;

/**
 * Donna's research writes what she found ("foundry@x.com (general inbox)", "not published").
 * Keep the usable part in the field and the rest in notes, rather than skipping the row.
 */
function tidyResearch(raw: Record<string, string | undefined>, notes: string[]) {
  const out: Record<string, string | undefined> = {};
  for (const [field, value] of Object.entries(raw)) {
    const text = value?.trim();
    out[field] = text && !PLACEHOLDER.test(text) ? text : undefined;
  }
  const keep = (field: string, label: string, pattern: RegExp) => {
    const text = out[field];
    if (!text) return;
    const found = pattern.exec(text)?.[0].replace(/[.,;]+$/, "");
    out[field] = found;
    if (found !== text) notes.push(`${label} (as researched): ${text}`);
  };
  keep("contactEmail", "Contact email", EMAIL_IN_TEXT);
  for (const [field, label] of [["contactFormUrl", "Contact form"], ["sourceUrl", "Source"], ["virtualLink", "Video link"]] as const) keep(field, label, URL_IN_TEXT);
  if (out.contactPhone && out.contactPhone.length > 40) {
    notes.push(`Contact phone (as researched): ${out.contactPhone}`);
    out.contactPhone = /\+?[\d().\s-]{10,20}\d/.exec(out.contactPhone)?.[0].trim();
  }
  return out;
}

/** One row of text (CSV or API) to validated input. Shared so the API and the CSV agree. */
export function toInput(given: Record<string, string | undefined>, extraNotes: string[] = []): { input: OpportunityInput } | { error: string } {
  const notes = [given.notes?.trim() ?? ""];
  const raw = tidyResearch(given, notes);
  const format = normalizeFormat(raw.format);
  if (raw.format && raw.format.trim().toLowerCase() !== format) notes.push(`Format (as researched): ${raw.format.trim()}`);
  const status = raw.status ? normalizeStatus(raw.status) : "researching";
  if (!status) return { error: `Unknown status "${raw.status}"` };
  const eventDate = parseEventDate(raw.eventDate);
  if (raw.eventDate && !eventDate) return { error: `Event date "${raw.eventDate}" is not a date` };
  const days: Record<string, string | null> = {};
  for (const field of ["lastContactAt", "nextFollowUp"] as const) {
    days[field] = parseDay(raw[field]);
    if (raw[field] && !days[field]) return { error: `${field === "nextFollowUp" ? "next_follow_up" : "last_contact_at"} "${raw[field]}" is not YYYY-MM-DD` };
  }
  const category = normalizeCategory(raw.category);
  if (raw.category && category === "other" && raw.category.trim().toLowerCase() !== "other") notes.push(`Category (as researched): ${raw.category.trim()}`);
  const channel = normalizeChannel(raw.channel);
  if (raw.channel && !channel) notes.push(`Channel (as researched): ${raw.channel.trim()}`);
  const parsed = opportunitySchema.safeParse({
    ...raw,
    category,
    format,
    channel,
    status,
    eventDate,
    lastContactAt: days.lastContactAt,
    nextFollowUp: days.nextFollowUp,
    audienceSize: raw.audienceSize && /^\d+$/.test(raw.audienceSize.replace(/[,~+]/g, "")) ? raw.audienceSize.replace(/[,~+]/g, "") : null,
    priority: raw.priority || undefined,
    followUpCount: raw.followUpCount || undefined,
    leadsGenerated: raw.leadsGenerated || undefined,
    clientsWon: raw.clientsWon || undefined,
    eventMinutes: raw.eventMinutes || null,
    notes: [...notes, ...extraNotes].filter(Boolean).join("\n"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: `${issue.path.join(".") || "row"}: ${issue.message}` };
  }
  const problem = checkOpportunity(parsed.data);
  return problem ? { error: problem } : { input: parsed.data };
}
