"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pinRequired } from "@/lib/app-lock/policy";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { readOpportunityCsv, toInput } from "@/lib/speaking/csv";
import { ACTIVITY_KINDS, addDays, parseEventDate, presentationSchema, validDay } from "@/lib/speaking/fields";
import { firmDateKey } from "@/lib/operations/schedule";
import {
  importOpportunities, logActivity, type ImportReport, saveDraft, saveOpportunity, savePresentation, saveSettings, setDraftStatus, setTalkLead,
} from "@/lib/speaking/store";

type Result = { error?: string };

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the fields.";
  if (error instanceof Error && !(error instanceof Prisma.PrismaClientKnownRequestError)) return error.message;
  return "That did not save. Try again.";
}

async function staff() {
  const { dataContext, session } = await requireStaffBrandOrThrow();
  return { dataContext, email: session.user.email, actor: session.user.name || session.user.email || "SWapp" };
}

function done(id?: string) {
  revalidatePath("/speaking", "layout");
  if (id) revalidatePath(`/speaking/opportunities/${id}`);
}

/** Form fields arrive as camelCase text, the same shape as one CSV row. */
export async function saveOpportunityAction(id: string | null, fields: Record<string, string>): Promise<Result & { id?: string }> {
  const { dataContext, actor } = await staff();
  try {
    const checked = toInput(Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, String(value ?? "")])));
    if ("error" in checked) return { error: checked.error };
    const saved = await saveOpportunity(dataContext, id, checked.input, actor);
    done(saved);
    return { id: saved };
  } catch (error) { return { error: reason(error) }; }
}

/**
 * Import Donna's CSV. `dryRun` (the default first step on the page) does the whole import
 * and rolls it back, so the preview is exactly what saving would do.
 */
export async function importCsvAction(text: string, dryRun = true): Promise<Result & { report?: ImportReport; problems?: Array<{ line: number; organization: string; error: string }> }> {
  const { dataContext, actor } = await staff();
  try {
    if (typeof text !== "string" || text.length > 5_000_000) return { error: "That file is too large." };
    const { rows, problems } = readOpportunityCsv(text);
    const report = rows.length ? await importOpportunities(dataContext, rows, actor, { dryRun: dryRun !== false }) : undefined;
    if (dryRun === false) done();
    return { report, problems };
  } catch (error) { return { error: reason(error) }; }
}

const activitySchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(ACTIVITY_KINDS),
  note: z.string().trim().max(2_000).transform((value) => value || null),
  nextFollowUp: z.string().trim().refine((value) => value === "" || validDay(value), "Use a real follow-up date").transform((value) => value || null),
  nextAction: z.string().trim().max(300).transform((value) => value || null),
  eventDate: z.string().trim().max(40),
});

export async function logActivityAction(raw: unknown): Promise<Result> {
  const { dataContext, actor } = await staff();
  try {
    const input = activitySchema.parse(raw);
    const eventDate = input.eventDate ? parseEventDate(input.eventDate) : null;
    if (input.eventDate && !eventDate) return { error: "Check the talk date and time." };
    await logActivity(dataContext, { ...input, eventDate, actor, now: new Date() });
    done(input.id);
    return {};
  } catch (error) { return { error: reason(error) }; }
}

/** Left a message or emailed: step 2 (waiting on reply). Talked to them: step 3 (talking). */
const QUICK = {
  left_message: { kind: "contacted", note: "Left a message", days: 3 },
  emailed: { kind: "contacted", note: "Emailed", days: 5 },
  talked: { kind: "replied", note: "Talked to them", days: 7 },
} as const;

/**
 * One tap from the call list: logs the outreach Tom just did by hand and sets the next
 * follow-up. Records only; SWapp does not call or email anyone.
 */
export async function quickLogAction(id: string, outcome: keyof typeof QUICK, alreadyContacted: boolean): Promise<Result> {
  const { dataContext, actor } = await staff();
  try {
    const step = QUICK[z.enum(["left_message", "emailed", "talked"]).parse(outcome)];
    const now = new Date();
    await logActivity(dataContext, {
      id: z.string().min(1).max(64).parse(id), kind: step.kind === "contacted" && alreadyContacted ? "followed_up" : step.kind, note: step.note,
      nextFollowUp: addDays(firmDateKey(now), step.days), nextAction: null, eventDate: null, actor, now,
    });
    done(id);
    return {};
  } catch (error) { return { error: reason(error) }; }
}

export async function setTalkLeadAction(opportunityId: string, leadId: string, linked: boolean): Promise<Result> {
  const { dataContext } = await staff();
  try {
    await setTalkLead(dataContext, z.string().min(1).parse(opportunityId), z.string().min(1).parse(leadId), z.boolean().parse(linked));
    done(opportunityId);
    return {};
  } catch (error) { return { error: reason(error) }; }
}

const draftSchema = z.object({
  opportunityId: z.string().min(1).max(64),
  draftId: z.string().max(64).transform((value) => value || null),
  toEmail: z.string().trim().max(254).transform((value) => value || null)
    .refine((value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Check the email address"),
  subject: z.string().trim().min(1, "Add a subject").max(300),
  body: z.string().trim().min(1, "Write the email").max(20_000),
});

/** Saves words only. Nothing in Speaking sends a message. */
export async function saveDraftAction(raw: unknown): Promise<Result> {
  const { dataContext } = await staff();
  try {
    const input = draftSchema.parse(raw);
    await saveDraft(dataContext, input);
    done(input.opportunityId);
    return {};
  } catch (error) { return { error: reason(error) }; }
}

/** Approve = Tom's yes to the words; Donna still waits for his same-turn "send". */
export async function setDraftStatusAction(draftId: string, to: "approved" | "draft" | "discarded"): Promise<Result> {
  const { dataContext, email } = await staff();
  // Only Tom's own accounts can approve outreach words.
  if (to === "approved" && !pinRequired(email)) return { error: "Only Tom can approve a draft." };
  try {
    await setDraftStatus(dataContext, z.string().min(1).parse(draftId), z.enum(["approved", "draft", "discarded"]).parse(to), new Date());
    done();
    return {};
  } catch (error) { return { error: reason(error) }; }
}

const settingsSchema = z.object({
  weeklyTarget: z.coerce.number().int().min(0).max(50).optional(),
  dailyCallTarget: z.coerce.number().int().min(0).max(100).optional(),
  monthlyContactTarget: z.coerce.number().int().min(0).max(1_000).optional(),
  bookingUrl: z.string().trim().max(500).transform((value) => value || null)
    .refine((value) => value === null || /^https:\/\//i.test(value), "The booking link must start with https://").optional(),
  newFeedLink: z.boolean().optional(),
});

export async function saveSettingsAction(raw: unknown): Promise<Result> {
  const { dataContext } = await staff();
  try {
    await saveSettings(dataContext, settingsSchema.parse(raw));
    done();
    return {};
  } catch (error) { return { error: reason(error) }; }
}

/** Presentations tab: form fields arrive as text. */
export async function savePresentationAction(id: string | null, fields: Record<string, string>): Promise<Result> {
  const { dataContext } = await staff();
  try {
    const clean = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, String(value ?? "").trim() || null]));
    const input = presentationSchema.parse({ ...clean, title: clean.title ?? "", status: clean.status ?? undefined, sortOrder: clean.sortOrder ?? undefined });
    await savePresentation(dataContext, id ? z.string().min(1).max(64).parse(id) : null, input);
    done();
    return {};
  } catch (error) { return { error: reason(error) }; }
}

