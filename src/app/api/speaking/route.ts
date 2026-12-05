import { NextResponse } from "next/server";
import { z } from "zod";
import { firmDateKey } from "@/lib/operations/schedule";
import { PipeBrandError, authenticatePipeRequest, resolveBrand } from "@/lib/pipe/contacts";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { toInput, type ImportRow } from "@/lib/speaking/csv";
import { ACTIVITY_KINDS, dueFollowUps, funnelStatus, parseEventDate, presentationSchema, talksThisWeek, validDay } from "@/lib/speaking/fields";
import {
  addContactResearch, getOpportunity, getSettings, saveNeeds, importOpportunities, listDrafts, listPresentations, saveOpportunity, listOpportunities, logActivity, saveDraft, savePresentation, setDraftStatus,
} from "@/lib/speaking/store";
import { needsSchema, readNeeds } from "@/lib/speaking/needs";
import { createBrandDataContext } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/**
 * Donna's Speaking API (pipe token). Nothing here sends a message: drafts are words for
 * Tom to approve in SWapp, and "handed_off" records that Donna made the Zoho draft.
 *
 * GET  ?brand=<slug>&view=today|all|drafts|presentations
 * POST { brand, op: "upsert", rows: [{ organization, ... snake_case as the CSV }], dry_run?: true }
 *      dry_run does the whole import and rolls it back: the report is what saving would do.
 * POST { brand, op: "edit", id, fields: { snake_case as the CSV } }   change some fields, keep the rest
 * POST { brand, op: "needs", id, needs: { members, struggles, … }, source? }   after a discovery call
 * POST { brand, op: "contact_research", contact_id, text }   about a person (Speaking contacts only)
 * POST { brand, op: "activity", id, kind, note?, next_follow_up?, next_action?, event_date? }
 * POST { brand, op: "draft", opportunity_id, to?, subject, body }
 * POST { brand, op: "handed_off", draft_id }
 * POST { brand, op: "presentation", id?, title, topic?, audience?, summary?, lengths?, status?, slides_url?, notes?, sort_order? }
 *      without id, the same title (any case) is updated rather than added twice
 */
async function authorize(request: Request, brandSlug: string | null | undefined) {
  const auth = authenticatePipeRequest(request.headers.get("authorization"));
  if (!auth.ok) {
    return { response: NextResponse.json({ error: auth.status === 503 ? "Pipe API is not configured." : "Unauthorized." }, { status: auth.status }) };
  }
  if (!checkRateLimit("speaking-api", 120, 60_000).allowed) return { response: NextResponse.json({ error: "Too many requests." }, { status: 429 }) };
  if (!brandSlug?.trim()) return { response: NextResponse.json({ error: "brand is required." }, { status: 400 }) };
  try {
    const brand = await resolveBrand(brandSlug.trim());
    return { context: createBrandDataContext({ brandId: brand.id, actorUserId: auth.actorUserId }) };
  } catch (error) {
    if (error instanceof PipeBrandError) return { response: NextResponse.json({ error: error.message }, { status: 404 }) };
    throw error;
  }
}

const snakeToCamel = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

export async function GET(request: Request) {
  const url = new URL(request.url);
  const checked = await authorize(request, url.searchParams.get("brand"));
  if (checked.response) return checked.response;
  const view = url.searchParams.get("view") ?? "today";
  if (view === "presentations") return NextResponse.json({ presentations: await listPresentations(checked.context) });
  if (view === "drafts") {
    const drafts = await listDrafts(checked.context, ["draft", "approved", "handed_off"]);
    return NextResponse.json({ drafts: drafts.map((draft) => ({ id: draft.id, opportunity_id: draft.opportunityId, organization: draft.opportunity.organization, to: draft.toEmail, subject: draft.subject, body: draft.body, status: draft.status, approved_at: draft.approvedAt })) });
  }
  const [rows, settings] = await Promise.all([listOpportunities(checked.context), getSettings(checked.context)]);
  const today = firmDateKey(new Date());
  const present = (row: (typeof rows)[number]) => ({ ...row, _count: undefined, linkedLeads: row._count.leads, status: funnelStatus(row), storedStatus: row.status });
  if (view === "all") return NextResponse.json({ today, opportunities: rows.map(present) });
  return NextResponse.json({
    today,
    goal: { booked: talksThisWeek(rows, today), target: settings.weeklyTarget },
    followUps: dueFollowUps(rows, today).map(present),
    talks: rows.filter((row) => row.status === "booked" && row.eventDate && firmDateKey(row.eventDate) >= today).map(present),
  });
}

const activitySchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(ACTIVITY_KINDS),
  note: z.string().trim().max(2_000).nullish().transform((value) => value || null),
  next_follow_up: z.string().refine(validDay, "next_follow_up must be YYYY-MM-DD").nullish().transform((value) => value ?? null),
  next_action: z.string().trim().max(300).nullish().transform((value) => value || null),
  event_date: z.string().max(40).nullish(),
});
const draftSchema = z.object({
  opportunity_id: z.string().min(1).max(64),
  to: z.string().trim().max(254).nullish().transform((value) => value || null)
    .refine((value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Check the email address"),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(20_000),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
  const checked = await authorize(request, typeof body.brand === "string" ? body.brand : null);
  if (checked.response) return checked.response;
  const actor = "Donna";
  try {
    if (body.op === "upsert") {
      if (!Array.isArray(body.rows) || body.rows.length > 2_000) return NextResponse.json({ error: "rows must be a list of up to 2,000." }, { status: 400 });
      const rows: ImportRow[] = [];
      const problems: Array<{ index: number; error: string }> = [];
      body.rows.forEach((raw, index) => {
        const fields = Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {})
          .filter(([, value]) => value !== null && value !== undefined && typeof value !== "object")
          .map(([key, value]) => [snakeToCamel(key), String(value)]));
        const result = toInput(fields);
        if ("error" in result) problems.push({ index, error: result.error });
        else rows.push({ line: index, id: /^[0-9a-f-]{36}$/i.test(fields.id ?? "") ? fields.id.toLowerCase() : null, input: result.input });
      });
      const report = rows.length
        ? await importOpportunities(checked.context, rows, actor, { dryRun: body.dry_run === true })
        : { dryRun: body.dry_run === true, created: 0, updated: 0, contacts: {}, rows: [] };
      return NextResponse.json({ ...report, problems });
    }
    if (body.op === "edit") {
      // Partial edit: the record's current values, with only the given fields replaced ("" clears one).
      const id = z.string().min(1).max(64).parse(body.id);
      const given = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? body.fields as Record<string, unknown> : null;
      if (!given) return NextResponse.json({ error: "fields must be an object." }, { status: 400 });
      const current = await getOpportunity(checked.context, id);
      if (!current) return NextResponse.json({ error: "That opportunity was not found." }, { status: 409 });
      const fields: Record<string, string> = {};
      for (const [key, value] of Object.entries(current)) {
        if (value instanceof Date) fields[key] = value.toISOString();
        else if (value !== null && typeof value !== "object") fields[key] = String(value);
      }
      if (current.introducedById) fields.introducedBy = current.introducedById;
      for (const [key, value] of Object.entries(given)) {
        if (value === null || typeof value !== "object") fields[snakeToCamel(key)] = value === null ? "" : String(value);
      }
      const result = toInput(fields);
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      await saveOpportunity(checked.context, id, result.input, actor);
      return NextResponse.json({ ok: true });
    }
    if (body.op === "needs") {
      const id = z.string().min(1).max(64).parse(body.id);
      const needs = needsSchema.parse(body.needs ?? {});
      const source = z.string().trim().max(300).nullish().parse(body.source) || null;
      await saveNeeds(checked.context, id, readNeeds(needs), source);
      return NextResponse.json({ ok: true });
    }
    if (body.op === "contact_research") {
      const contactId = z.string().min(1).max(64).parse(body.contact_id);
      const text = z.string().trim().min(1).max(4_000).parse(body.text);
      await addContactResearch(checked.context, contactId, text, firmDateKey(new Date()));
      return NextResponse.json({ ok: true });
    }
    if (body.op === "activity") {
      const input = activitySchema.parse(body);
      const eventDate = input.event_date ? parseEventDate(input.event_date) : null;
      if (input.event_date && !eventDate) return NextResponse.json({ error: "event_date is not a date." }, { status: 400 });
      await logActivity(checked.context, { id: input.id, kind: input.kind, note: input.note, nextFollowUp: input.next_follow_up, nextAction: input.next_action, eventDate, actor, now: new Date() });
      return NextResponse.json({ ok: true });
    }
    if (body.op === "draft") {
      const input = draftSchema.parse(body);
      await saveDraft(checked.context, { opportunityId: input.opportunity_id, draftId: null, toEmail: input.to, subject: input.subject, body: input.body });
      return NextResponse.json({ ok: true });
    }
    if (body.op === "presentation") {
      const fields = Object.fromEntries(Object.entries(body).map(([key, value]) => [snakeToCamel(key), value]));
      const id = typeof body.id === "string" && body.id ? body.id : null;
      const saved = await savePresentation(checked.context, id, presentationSchema.parse(fields));
      return NextResponse.json({ ok: true, id: saved });
    }
    if (body.op === "handed_off") {
      await setDraftStatus(checked.context, z.string().min(1).max(64).parse(body.draft_id), "handed_off", new Date());
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "op must be upsert, edit, needs, contact_research, activity, draft, handed_off or presentation." }, { status: 400 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0]?.message ?? "Check the fields." }, { status: 400 });
    if (error instanceof Error && /not found|not in a state|needs its date/.test(error.message)) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
