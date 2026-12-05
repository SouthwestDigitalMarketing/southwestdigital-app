/**
 * Speaking engagements (Tom, 2026-12-02): field rules shared by the pages, the CSV
 * import and Donna's API. The field list is Donna's ~/Documents/speaking/swapp-fields.md.
 * Day fields are firm-local "YYYY-MM-DD" text; the event slot is an instant.
 */
import { z } from "zod";
import { firmDateKey, firmInstant } from "@/lib/operations/schedule";

export const CATEGORIES = [
  "chamber", "bni", "civic_club", "reia", "landlord_pm", "realtor", "professional",
  "podcast", "webinar", "meetup", "sbdc_library", "other",
] as const;
export const FORMATS = ["in_person", "virtual", "hybrid"] as const;
export const CHANNELS = ["email", "phone", "form", "dm", "in_person", "referral"] as const;
/**
 * The speaking funnel (Tom, 2026-12-03: "similar to our leads funnel"): five numbered steps,
 * each a fact about where we are, plus declined. Being due is shown on its own, never as a step.
 */
export const STATUSES = ["researching", "contacted", "talking", "booked", "done", "declined"] as const;
export const ACTIVITY_KINDS = ["contacted", "replied", "followed_up", "booked", "spoke", "declined", "note"] as const;

export const INTENTS = ["pitch", "attend", "both"] as const;
export const TOPICS = ["rental_books", "ai_owners", "succession"] as const;
export const REGIONS = [
  "conroe_montgomery", "woodlands_spring", "houston", "austin", "dfw", "san_antonio", "texas", "national", "online",
] as const;
export const ADMISSIONS = ["free", "discounted", "paid", "unknown"] as const;
export const RECORDING = ["unknown", "asked", "allowed", "not_allowed"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Region = (typeof REGIONS)[number];
export type Status = (typeof STATUSES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  chamber: "Chamber",
  bni: "BNI",
  civic_club: "Civic club",
  reia: "Investor club (REIA)",
  landlord_pm: "Landlords / property managers",
  realtor: "Realtors",
  professional: "Professional group",
  podcast: "Podcast",
  webinar: "Webinar",
  meetup: "Meetup",
  sbdc_library: "SBDC / library",
  other: "Other",
};

export const STATUS_LABEL: Record<Status, string> = {
  researching: "Not contacted",
  contacted: "Waiting on reply",
  talking: "Talking",
  booked: "Booked",
  done: "Talk given",
  declined: "Declined",
};

/** Funnel steps 1-5 in order; declined is off the funnel. */
export const FUNNEL: readonly Status[] = ["researching", "contacted", "talking", "booked", "done"];

/** What moves a record to the next step. */
export const NEXT_STEP: Record<Status, string> = {
  researching: "Reach out",
  contacted: "Follow up until they answer",
  talking: "Agree a date",
  booked: "Give the talk",
  done: "Log the leads it brought in",
  declined: "Revisit later",
};

export function funnelStep(status: Status): number | null {
  const index = FUNNEL.indexOf(status);
  return index < 0 ? null : index + 1;
}

export const FORMAT_LABEL: Record<(typeof FORMATS)[number], string> = {
  in_person: "In person",
  virtual: "Virtual",
  hybrid: "Hybrid",
};

export const INTENT_LABEL: Record<(typeof INTENTS)[number], string> = {
  pitch: "Pitch a talk",
  attend: "Attend to meet people",
  both: "Attend and pitch",
};

export const TOPIC_LABEL: Record<(typeof TOPICS)[number], string> = {
  rental_books: "Rental property books / QuickBooks",
  ai_owners: "AI for business owners",
  succession: "Ready to sell or hand on the business",
};

export const REGION_LABEL: Record<Region, string> = {
  conroe_montgomery: "Conroe / Montgomery",
  woodlands_spring: "Woodlands / Spring",
  houston: "Houston",
  austin: "Austin",
  dfw: "Dallas / Fort Worth",
  san_antonio: "San Antonio",
  texas: "Texas",
  national: "National",
  online: "Online",
};

export const ADMISSION_LABEL: Record<(typeof ADMISSIONS)[number], string> = {
  free: "Free for speakers",
  discounted: "Discounted for speakers",
  paid: "Speakers pay",
  unknown: "Not known",
};

export const RECORDING_LABEL: Record<(typeof RECORDING)[number], string> = {
  unknown: "Not asked yet",
  asked: "Asked, waiting",
  allowed: "Allowed",
  not_allowed: "Not allowed",
};

/** Work outward from home (Tom, 2026-12-03): Conroe first, national and online last. */
export const REGION_ORDER: Record<Region, number> = {
  conroe_montgomery: 0, woodlands_spring: 1, houston: 2, austin: 3, dfw: 3, san_antonio: 3, texas: 4, national: 5, online: 5,
};

const REGION_WORDS: Array<[RegExp, Region]> = [
  [/conroe|montgomery|willis|magnolia|lake conroe/, "conroe_montgomery"],
  [/woodlands|spring|shenandoah|tomball|kingwood|humble/, "woodlands_spring"],
  [/houston|katy|sugar land|pearland|cypress|pasadena|league city|bay area/, "houston"],
  [/austin|round rock/, "austin"],
  [/dallas|fort worth|dfw|plano|frisco|arlington|irving/, "dfw"],
  [/san antonio/, "san_antonio"],
  [/online|virtual|zoom|podcast|webinar/, "online"],
  [/national|nationwide|usa|u\.s\./, "national"],
  [/texas/, "texas"],
];

/** The region as written, or a guess from the city; null when nothing fits. */
export function normalizeRegion(raw: string | null | undefined, city?: string | null): Region | null {
  const given = pick(REGIONS, raw);
  if (given) return given;
  const text = `${raw ?? ""} ${city ?? ""}`.toLowerCase();
  return REGION_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** Donna writes "pitch-to-speak", "attend-to-network", "both". */
export function normalizeIntent(raw: string | null | undefined): (typeof INTENTS)[number] | null {
  const text = (raw ?? "").trim().toLowerCase();
  if (!text) return null;
  if (text.includes("both")) return "both";
  if (/attend|network/.test(text)) return "attend";
  if (/pitch|speak/.test(text)) return "pitch";
  return null;
}

export const normalizeTopic = (raw: string | null | undefined) => pick(TOPICS, raw);

export function normalizeAdmission(raw: string | null | undefined): (typeof ADMISSIONS)[number] | null {
  const text = (raw ?? "").trim().toLowerCase();
  if (!text) return null;
  const exact = pick(ADMISSIONS, text);
  if (exact) return exact;
  if (/discount/.test(text)) return "discounted";
  if (/^free|complimentary|comped/.test(text)) return "free";
  if (/paid|\$\d/.test(text)) return "paid";
  return null;
}

export function normalizeRecording(raw: string | null | undefined): (typeof RECORDING)[number] | null {
  const text = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!text) return null;
  return pick(RECORDING, text) ?? (/^(yes|ok|permitted)/.test(text) ? "allowed" : /^no/.test(text) ? "not_allowed" : null);
}

/** Statuses still being worked; these drive the daily follow-up list. */
export const OPEN_STATUSES: readonly Status[] = ["researching", "contacted", "talking"];

/** Donna stops after three follow-ups; the page then offers "mark declined". */
export const FOLLOW_UP_LIMIT = 3;

export const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Donna's research wrote format as free text ("virtual (zoom)", "in_person + webcasts").
 * Mixed answers are hybrid; anything unrecognised is left blank (the importer keeps the
 * original text in notes).
 */
export function normalizeFormat(raw: string | null | undefined): (typeof FORMATS)[number] | null {
  const text = (raw ?? "").trim().toLowerCase();
  if (!text) return null;
  if ((FORMATS as readonly string[]).includes(text)) return text as (typeof FORMATS)[number];
  const inPerson = /in[_ -]?person|meetups?\b|social events/.test(text);
  const virtual = /virtual|online|zoom|webinar|webcast/.test(text);
  if (text.includes("hybrid") || (inPerson && virtual)) return "hybrid";
  if (inPerson) return "in_person";
  if (virtual) return "virtual";
  return null;
}

export function pick<T extends string>(values: readonly T[], raw: string | null | undefined): T | null {
  const text = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (values as readonly string[]).includes(text) ? (text as T) : null;
}

export const normalizeCategory = (raw: string | null | undefined): Category => pick(CATEGORIES, raw) ?? "other";
export const normalizeChannel = (raw: string | null | undefined) => pick(CHANNELS, raw);
/**
 * Funnel step from text. "follow_up" was a status before the funnel (2026-12-03); it meant
 * we had reached out, so it reads as contacted. "replied" means a conversation: talking.
 */
export function normalizeStatus(raw: string | null | undefined): Status | null {
  const text = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (text === "follow_up" || text === "followed_up") return "contacted";
  if (text === "replied") return "talking";
  return pick(STATUSES, text);
}

/**
 * Event slot from text. An explicit offset or Z is an instant; "YYYY-MM-DD HH:MM" (or with
 * T, optionally "6:00 PM") is Central wall time; a bare date is noon Central. Words after
 * the time are ignored ("2026-12-05 6:00 PM (holiday party)").
 */
export function parseEventDate(raw: string | null | undefined): Date | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(text)) {
    const at = new Date(text);
    return Number.isFinite(at.getTime()) ? at : null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?:\s*([ap])\.?m\.?\b)?)?/i.exec(text);
  if (!match || !validDay(match[1])) return null;
  let hour = match[2] === undefined ? 12 : Number(match[2]);
  if (match[4]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[4].toLowerCase() === "p" ? 12 : 0);
  }
  const minute = match[3] === undefined ? 0 : Number(match[3]);
  if (hour > 23 || minute > 59) return null;
  return new Date(firmInstant(match[1], hour).getTime() + minute * 60_000);
}

export function validDay(text: string): boolean {
  if (!DAY_KEY.test(text)) return false;
  const [y, m, d] = text.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d;
}

/** A day field from text: "YYYY-MM-DD" (time part dropped) or null. */
export function parseDay(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim().slice(0, 10);
  return validDay(text) ? text : null;
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Monday of the firm-local week containing `dateKey` (weeks run Monday to Sunday). */
export function weekStart(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(dateKey, -((weekday + 6) % 7));
}

/** The funnel step a stored row is on (old "follow_up" rows read as contacted). */
export function funnelStatus(row: { status: string }): Status {
  return normalizeStatus(row.status) ?? "researching";
}

type FollowUpRow = { status: string; nextFollowUp: string | null; priority: number; organization: string };

/** Today's outreach list (Donna's view 1): open rows due today or earlier, best fit first, then oldest due. */
export function dueFollowUps<T extends FollowUpRow>(rows: T[], today: string): T[] {
  return rows
    .filter((row) => OPEN_STATUSES.includes(funnelStatus(row)) && row.nextFollowUp !== null && row.nextFollowUp <= today)
    .sort((a, b) => a.priority - b.priority || (a.nextFollowUp ?? "").localeCompare(b.nextFollowUp ?? "") || a.organization.localeCompare(b.organization));
}

type CallRow = FollowUpRow & { region: string | null };

/**
 * The phone call list (Tom, 2026-12-03): what is due today, nearest first (Conroe, then
 * Woodlands, Houston, the rest of Texas, national/online), then best fit, then oldest due.
 */
export function callList<T extends CallRow>(rows: T[], today: string): T[] {
  const tier = (row: CallRow) => REGION_ORDER[row.region as Region] ?? 6;
  return dueFollowUps(rows, today).sort((a, b) => tier(a) - tier(b) || a.priority - b.priority
    || (a.nextFollowUp ?? "").localeCompare(b.nextFollowUp ?? "") || a.organization.localeCompare(b.organization));
}

/** Days until an application deadline, or null when none or already past. */
export function deadlineSoon(deadline: string | null, today: string, within = 21): number | null {
  if (!deadline || deadline < today) return null;
  const left = daysLate(today, deadline);
  return left <= within ? left : null;
}

export function daysLate(nextFollowUp: string, today: string): number {
  const [a, b] = [nextFollowUp, today].map((key) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))));
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

type BookedRow = { status: string; eventDate: Date | null };

/** Talks booked (or already given) whose slot falls in the week of `today`, Monday to Sunday, Central. */
export function talksThisWeek(rows: BookedRow[], today: string): number {
  const from = weekStart(today);
  const to = addDays(from, 6);
  return rows.filter((row) => (row.status === "booked" || row.status === "done") && row.eventDate !== null)
    .filter((row) => {
      const day = firmDateKey(row.eventDate as Date);
      return day >= from && day <= to;
    }).length;
}

const text = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable().optional();
const url = z.string().trim().max(500).transform((value) => value || null)
  .refine((value) => value === null || /^https?:\/\//i.test(value), "Links must start with http:// or https://")
  .nullable().optional();
const count = z.coerce.number().int().min(0).max(100_000);

/** Fields Tom and Donna edit. Unknown keys are dropped, so brandId or id can never be set this way. */
export const opportunitySchema = z.object({
  organization: z.string().trim().min(1, "Organization is required").max(200),
  category: z.enum(CATEGORIES).default("other"),
  format: z.enum(FORMATS).nullable().optional(),
  city: text(200),
  meetingCadence: text(300),
  meetingDayTime: text(300),
  venue: text(500),
  virtualLink: url,
  audience: text(1_000),
  audienceSize: count.nullable().optional(),
  howTheyBook: text(1_000),
  contactName: text(200),
  contactEmail: z.string().trim().max(254).transform((value) => value || null)
    .refine((value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Check the email address").nullable().optional(),
  contactPhone: text(40),
  contactFormUrl: url,
  sourceUrl: url,
  channel: z.enum(CHANNELS).nullable().optional(),
  status: z.enum(STATUSES).default("researching"),
  priority: z.coerce.number().int().min(1).max(3).default(3),
  talkTitle: text(200),
  eventDate: z.date().nullable().optional(),
  eventMinutes: z.coerce.number().int().min(5).max(600).nullable().optional(),
  lastContactAt: z.string().refine(validDay, "Use YYYY-MM-DD").nullable().optional(),
  nextFollowUp: z.string().refine(validDay, "Use YYYY-MM-DD").nullable().optional(),
  nextAction: text(300),
  followUpCount: count.default(0),
  leadSource: text(200),
  leadsGenerated: count.default(0),
  clientsWon: count.default(0),
  notes: text(10_000),
  intent: z.enum(INTENTS).nullable().optional(),
  topic: z.enum(TOPICS).nullable().optional(),
  region: z.enum(REGIONS).nullable().optional(),
  nextEventAt: z.date().nullable().optional(),
  applicationDeadline: z.string().refine(validDay, "Use YYYY-MM-DD").nullable().optional(),
  applicationUrl: url,
  speakerAdmission: z.enum(ADMISSIONS).nullable().optional(),
  costNotes: text(500),
  audienceFit: z.coerce.number().int().min(1).max(5).nullable().optional(),
  recording: z.enum(RECORDING).nullable().optional(),
  /** A Contact id, or a name the store looks up; never written as-is. */
  introducedBy: text(200),
});
export type OpportunityInput = z.infer<typeof opportunitySchema>;

/** A booked talk needs its slot; Tom saying yes to a date is what "booked" means. */
export function checkOpportunity(input: OpportunityInput): string | null {
  if (input.status === "booked" && !input.eventDate) return "A booked talk needs its date and time.";
  return null;
}

export const PRESENTATION_STATUSES = ["draft", "ready", "retired"] as const;
export const PRESENTATION_STATUS_LABEL: Record<(typeof PRESENTATION_STATUSES)[number], string> = {
  draft: "Draft, not approved",
  ready: "Ready to give",
  retired: "Retired",
};

/** A talk on the Presentations tab. Unknown keys are dropped, so brandId cannot be set. */
export const presentationSchema = z.object({
  title: z.string().trim().min(1, "Give the talk a title").max(200),
  topic: z.enum(TOPICS).nullable().optional(),
  audience: text(1_000),
  summary: text(5_000),
  lengths: text(200),
  status: z.enum(PRESENTATION_STATUSES).default("draft"),
  slidesUrl: url,
  notes: text(10_000),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(100),
});
export type PresentationInput = z.infer<typeof presentationSchema>;

