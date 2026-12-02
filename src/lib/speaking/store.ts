import "server-only";

import type { Prisma } from "@prisma/client";
import { firmDateKey } from "@/lib/operations/schedule";
import { samePerson, splitPipeName, toE164 } from "@/lib/pipe/contacts";
import { withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import type { ImportRow } from "./csv";
import { ACTIVITY_KINDS, STATUS_LABEL, type OpportunityInput } from "./fields";

type Tx = Prisma.TransactionClient;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const listSelect = {
  id: true, organization: true, category: true, format: true, city: true, status: true, priority: true,
  nextFollowUp: true, nextAction: true, followUpCount: true, eventDate: true, eventMinutes: true,
  venue: true, virtualLink: true, contactName: true, contactEmail: true, talkTitle: true,
  leadsGenerated: true, clientsWon: true, lastContactAt: true, updatedAt: true,
  _count: { select: { leads: true } },
} as const satisfies Prisma.SpeakingOpportunitySelect;

export type OpportunityListRow = Prisma.SpeakingOpportunityGetPayload<{ select: typeof listSelect }>;

export function listOpportunities(context: BrandDataContext): Promise<OpportunityListRow[]> {
  return withBrandDataTransaction(context, (tx) => tx.speakingOpportunity.findMany({
    where: { brandId: context.brandId },
    select: listSelect,
    orderBy: [{ priority: "asc" }, { organization: "asc" }],
  }));
}

export function getOpportunity(context: BrandDataContext, id: string) {
  return withBrandDataTransaction(context, (tx) => tx.speakingOpportunity.findFirst({
    where: { id, brandId: context.brandId },
    include: {
      activities: { orderBy: { at: "desc" }, take: 100 },
      leads: { include: { lead: { select: { id: true, name: true, company: true, isActive: true } } }, orderBy: { createdAt: "asc" } },
      drafts: { where: { status: { not: "discarded" } }, orderBy: { createdAt: "desc" } },
      contact: { select: { id: true, name: true } },
    },
  }));
}

export async function getSettings(context: BrandDataContext) {
  const row = await withBrandDataTransaction(context, (tx) => tx.speakingSettings.findUnique({ where: { brandId: context.brandId } }));
  return row ?? { brandId: context.brandId, weeklyTarget: 2, feedVersion: 0, feedUserId: null, bookingUrl: null, updatedAt: null };
}

/**
 * Match the opportunity's contact to a SWapp Contact in this brand: email first, then a
 * phone whose name fits (as pipe does). With `create`, a missing contact is added.
 */
async function linkContact(tx: Tx, brandId: string, input: OpportunityInput, create: boolean): Promise<string | null> {
  const email = input.contactEmail ?? null;
  const phoneE164 = toE164(input.contactPhone);
  const live = { brandId, isActive: true };
  if (email) {
    const byEmail = await tx.contact.findFirst({ where: { ...live, email: { equals: email, mode: "insensitive" } }, select: { id: true }, orderBy: { createdAt: "asc" } });
    if (byEmail) return byEmail.id;
  }
  if (phoneE164) {
    const byPhone = await tx.contact.findFirst({ where: { ...live, phoneE164 }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
    if (byPhone && samePerson(input.contactName, byPhone.name)) return byPhone.id;
  }
  if (!create || !input.contactName || (!email && !phoneE164)) return null;
  const [firstName, lastName] = splitPipeName(input.contactName);
  const created = await tx.contact.create({
    data: { brandId, name: input.contactName, firstName, lastName, email, phoneNumber: input.contactPhone ?? null, phoneE164, company: input.organization },
    select: { id: true },
  });
  return created.id;
}

const BOOKED = new Set(["booked", "done"]);

/** Create or update one opportunity. A booked talk adds its contact to Contacts. */
export async function saveOpportunity(context: BrandDataContext, id: string | null, input: OpportunityInput, actor: string): Promise<string> {
  return withBrandDataTransaction(context, async (tx) => {
    const existing = id ? await tx.speakingOpportunity.findFirst({ where: { id, brandId: context.brandId }, select: { id: true, status: true, contactId: true } }) : null;
    if (id && !existing) throw new Error("That opportunity was not found.");
    const contactId = existing?.contactId ?? await linkContact(tx, context.brandId, input, BOOKED.has(input.status));
    if (existing) {
      await tx.speakingOpportunity.update({ where: { id: existing.id }, data: { ...input, contactId } });
      if (existing.status !== input.status) {
        await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: existing.id, kind: "status", note: `Status: ${STATUS_LABEL[input.status]}`, actor } });
      }
      return existing.id;
    }
    const row = await tx.speakingOpportunity.create({ data: { ...input, brandId: context.brandId, contactId }, select: { id: true } });
    await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: row.id, kind: "note", note: "Added", actor } });
    return row.id;
  });
}

const sameText = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Once a row is in SWapp, SWapp owns its progress: a re-import fills these only when empty. */
const PROGRESS_FIELDS = ["status", "lastContactAt", "nextFollowUp", "nextAction", "followUpCount", "eventDate", "eventMinutes", "leadsGenerated", "clientsWon", "notes"] as const;

function isEmpty(value: unknown) {
  return value === null || value === undefined || value === "" || value === 0 || value === "researching";
}

/** The update for a re-imported row: research fields from the CSV, progress kept unless empty. */
export function importUpdate(existing: Record<string, unknown>, input: OpportunityInput): Partial<OpportunityInput> {
  const data: Partial<OpportunityInput> = { ...input };
  for (const field of PROGRESS_FIELDS) {
    if (!isEmpty(existing[field])) delete data[field];
  }
  return data;
}

/**
 * Import Donna's CSV rows: match by id, else organization + city; update matches, add the
 * rest. Existing contacts are linked; no new Contacts are made from research rows.
 */
export async function importOpportunities(context: BrandDataContext, rows: ImportRow[], actor: string) {
  return withBrandDataTransaction(context, async (tx) => {
    const existing = await tx.speakingOpportunity.findMany({ where: { brandId: context.brandId }, select: { id: true, organization: true, city: true, contactId: true, ...Object.fromEntries(PROGRESS_FIELDS.map((field) => [field, true])) } as Prisma.SpeakingOpportunitySelect }) as Array<Record<string, unknown> & { id: string; organization: string; city: string | null; contactId: string | null }>;
    let created = 0;
    let updated = 0;
    for (const row of rows) {
      const match = existing.find((item) => row.id && item.id === row.id)
        ?? existing.find((item) => sameText(item.organization, row.input.organization) && sameText(item.city, row.input.city));
      const contactId = match?.contactId ?? await linkContact(tx, context.brandId, row.input, false);
      if (match) {
        await tx.speakingOpportunity.update({ where: { id: match.id }, data: { ...importUpdate(match, row.input), contactId } });
        updated += 1;
      } else {
        const added = await tx.speakingOpportunity.create({
          data: { ...row.input, ...(row.id ? { id: row.id } : {}), brandId: context.brandId, contactId },
          select: { id: true, organization: true, city: true, contactId: true },
        });
        await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: added.id, kind: "imported", note: `Imported (CSV line ${row.line})`, actor } });
        existing.push(added);
        created += 1;
      }
    }
    return { created, updated };
  });
}

/**
 * Log what happened and move the record along. Booking needs the slot, which Tom has
 * already agreed; nothing here contacts anyone.
 */
export async function logActivity(context: BrandDataContext, args: {
  id: string; kind: ActivityKind; note: string | null; nextFollowUp: string | null; nextAction: string | null; eventDate: Date | null; actor: string; now: Date;
}) {
  return withBrandDataTransaction(context, async (tx) => {
    const row = await tx.speakingOpportunity.findFirst({ where: { id: args.id, brandId: context.brandId }, select: { id: true, followUpCount: true, contactId: true, organization: true, contactName: true, contactEmail: true, contactPhone: true } });
    if (!row) throw new Error("That opportunity was not found.");
    const today = firmDateKey(args.now);
    const data: Prisma.SpeakingOpportunityUpdateInput = {};
    if (args.kind === "contacted" || args.kind === "followed_up") {
      data.status = "contacted";
      data.lastContactAt = today;
      if (args.kind === "followed_up") data.followUpCount = row.followUpCount + 1;
    }
    if (args.kind === "replied") data.lastContactAt = today;
    if (args.kind === "booked") {
      if (!args.eventDate) throw new Error("A booked talk needs its date and time.");
      data.status = "booked";
      data.eventDate = args.eventDate;
      if (!row.contactId) {
        const contactId = await linkContact(tx, context.brandId, { organization: row.organization, contactName: row.contactName, contactEmail: row.contactEmail, contactPhone: row.contactPhone } as OpportunityInput, true);
        if (contactId) data.contact = { connect: { id: contactId } };
      }
    }
    if (args.kind === "spoke") data.status = "done";
    if (args.kind === "declined") data.status = "declined";
    // A new follow-up day replaces the old one; booking, speaking or declining clears it.
    if (args.nextFollowUp !== null) data.nextFollowUp = args.nextFollowUp;
    else if (args.kind === "booked" || args.kind === "spoke" || args.kind === "declined") data.nextFollowUp = null;
    if (args.nextAction !== null) data.nextAction = args.nextAction;
    await tx.speakingOpportunity.update({ where: { id: row.id }, data });
    await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: row.id, kind: args.kind, note: args.note, actor: args.actor } });
  });
}

/** Link or unlink a CRM lead that came from this talk. */
export async function setTalkLead(context: BrandDataContext, opportunityId: string, leadId: string, linked: boolean) {
  return withBrandDataTransaction(context, async (tx) => {
    const [opportunity, lead] = await Promise.all([
      tx.speakingOpportunity.findFirst({ where: { id: opportunityId, brandId: context.brandId }, select: { id: true } }),
      tx.meetingLead.findFirst({ where: { id: leadId, brandId: context.brandId }, select: { id: true } }),
    ]);
    if (!opportunity || !lead) throw new Error("That talk or lead was not found.");
    if (linked) {
      await tx.speakingLead.upsert({
        where: { opportunityId_leadId: { opportunityId, leadId } },
        create: { brandId: context.brandId, opportunityId, leadId },
        update: {},
      });
    } else {
      await tx.speakingLead.deleteMany({ where: { brandId: context.brandId, opportunityId, leadId } });
    }
  });
}

export function listLeadChoices(context: BrandDataContext) {
  return withBrandDataTransaction(context, (tx) => tx.meetingLead.findMany({
    where: { brandId: context.brandId, isActive: true },
    select: { id: true, name: true, company: true },
    orderBy: { createdAt: "desc" },
    take: 300,
  }));
}

/**
 * Drafts. SWapp never sends: approve records Tom's yes to the words; Donna picks approved
 * drafts up through the API, makes a Zoho draft and sends only on Tom's same-turn "send".
 */
export async function saveDraft(context: BrandDataContext, args: { opportunityId: string; draftId: string | null; toEmail: string | null; subject: string; body: string }) {
  return withBrandDataTransaction(context, async (tx) => {
    const opportunity = await tx.speakingOpportunity.findFirst({ where: { id: args.opportunityId, brandId: context.brandId }, select: { id: true } });
    if (!opportunity) throw new Error("That opportunity was not found.");
    const fields = { toEmail: args.toEmail, subject: args.subject, body: args.body };
    if (args.draftId) {
      // Changing the words takes back an earlier approval.
      const changed = await tx.speakingDraft.updateMany({
        where: { id: args.draftId, brandId: context.brandId, opportunityId: opportunity.id, status: { in: ["draft", "approved"] } },
        data: { ...fields, status: "draft", approvedAt: null, approvedByUserId: null },
      });
      if (!changed.count) throw new Error("That draft can no longer be changed.");
      return args.draftId;
    }
    const row = await tx.speakingDraft.create({ data: { ...fields, brandId: context.brandId, opportunityId: opportunity.id }, select: { id: true } });
    return row.id;
  });
}

export async function setDraftStatus(context: BrandDataContext, draftId: string, to: "approved" | "draft" | "discarded" | "handed_off", now: Date) {
  return withBrandDataTransaction(context, async (tx) => {
    const from = to === "handed_off" ? ["approved"] : to === "approved" ? ["draft"] : ["draft", "approved"];
    const changed = await tx.speakingDraft.updateMany({
      where: { id: draftId, brandId: context.brandId, status: { in: from } },
      data: to === "approved"
        ? { status: to, approvedAt: now, approvedByUserId: context.actorUserId }
        : to === "handed_off" ? { status: to, handedOffAt: now } : { status: to, approvedAt: null, approvedByUserId: null },
    });
    if (!changed.count) throw new Error("That draft is not in a state that allows this.");
  });
}

export function listDrafts(context: BrandDataContext, statuses: string[]) {
  return withBrandDataTransaction(context, (tx) => tx.speakingDraft.findMany({
    where: { brandId: context.brandId, status: { in: statuses } },
    include: { opportunity: { select: { id: true, organization: true, contactName: true } } },
    orderBy: { createdAt: "asc" },
  }));
}

export async function saveSettings(context: BrandDataContext, data: { weeklyTarget?: number; bookingUrl?: string | null; newFeedLink?: boolean }) {
  return withBrandDataTransaction(context, async (tx) => {
    const current = await tx.speakingSettings.findUnique({ where: { brandId: context.brandId } });
    const feed = data.newFeedLink ? { feedVersion: (current?.feedVersion ?? 0) + 1, feedUserId: context.actorUserId } : {};
    const fields = { ...(data.weeklyTarget !== undefined ? { weeklyTarget: data.weeklyTarget } : {}), ...(data.bookingUrl !== undefined ? { bookingUrl: data.bookingUrl } : {}), ...feed };
    return tx.speakingSettings.upsert({ where: { brandId: context.brandId }, create: { brandId: context.brandId, ...fields }, update: fields });
  });
}
