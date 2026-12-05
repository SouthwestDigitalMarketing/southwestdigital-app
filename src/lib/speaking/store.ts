import "server-only";

import { ContactTagKind, type Prisma } from "@prisma/client";
import { firmDateKey, firmInstant } from "@/lib/operations/schedule";
import { samePerson, splitPipeName, toE164 } from "@/lib/pipe/contacts";
import { withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import type { ImportRow } from "./csv";
import { ACTIVITY_KINDS, type PresentationInput, STATUS_LABEL, funnelStatus, type OpportunityInput } from "./fields";
import type { Needs } from "./needs";

type Tx = Prisma.TransactionClient;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const listSelect = {
  id: true, organization: true, category: true, format: true, city: true, status: true, priority: true,
  nextFollowUp: true, nextAction: true, followUpCount: true, eventDate: true, eventMinutes: true,
  venue: true, virtualLink: true, contactName: true, contactEmail: true, contactPhone: true, contactFormUrl: true,
  sourceUrl: true, talkTitle: true, region: true, intent: true, topic: true, nextEventAt: true, applicationDeadline: true,
  contactId: true, introducedBy: { select: { id: true, name: true } },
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
      contact: { select: { id: true, name: true, roleTitle: true, email: true, phoneNumber: true, notes: true, company: true } },
      introducedBy: { select: { id: true, name: true, roleTitle: true, company: true } },
    },
  }));
}

export async function getSettings(context: BrandDataContext) {
  const row = await withBrandDataTransaction(context, (tx) => tx.speakingSettings.findUnique({ where: { brandId: context.brandId } }));
  return row ?? { brandId: context.brandId, weeklyTarget: 2, dailyCallTarget: 5, monthlyContactTarget: 25, feedVersion: 0, feedUserId: null, bookingUrl: null, updatedAt: null };
}

const OUTREACH_KINDS = ["contacted", "followed_up"];

/** Goal counts: outreach logged today, and organizers reached this calendar month (Central). */
export async function outreachCounts(context: BrandDataContext, today: string) {
  const dayStart = firmInstant(today, 0);
  const monthStart = firmInstant(`${today.slice(0, 7)}-01`, 0);
  return withBrandDataTransaction(context, async (tx) => {
    const [callsToday, month] = await Promise.all([
      tx.speakingActivity.count({ where: { brandId: context.brandId, kind: { in: OUTREACH_KINDS }, at: { gte: dayStart } } }),
      tx.speakingActivity.findMany({ where: { brandId: context.brandId, kind: { in: OUTREACH_KINDS }, at: { gte: monthStart } }, select: { opportunityId: true }, distinct: ["opportunityId"] }),
    ]);
    return { callsToday, reachedThisMonth: month.length };
  });
}

export const SPEAKING_TAG_KEY = "speaking";

/** "Silver Fox Advisors - Lunch & Learns" → "Silver Fox Advisors": the organizer's company. */
export function organizerCompany(organization: string): string {
  return organization.split(/\s+[-–—]\s+/)[0].trim().slice(0, 200) || organization.slice(0, 200);
}

/** No name published: a placeholder that says so, never an invented name (Donna's rule). */
export function placeholderName(organization: string): string {
  return `Unknown Speaker Booker - ${organizerCompany(organization)}`;
}

const isPlaceholder = (name: string | null | undefined) => /^unknown\b/i.test((name ?? "").trim());

/**
 * Research writes "Graeme Ward (Owner/President); Jim Robertson (facilitator)". A Contact is
 * one person: the first name listed, with the bracketed part as their role. The full text
 * stays on the opportunity.
 */
export function researchedPerson(raw: string | null | undefined): { name: string; role: string | null } | null {
  const first = (raw ?? "").split(/;|\s+\/\s+|\s+and\s+/i)[0].trim();
  if (!first || isPlaceholder(first)) return null;
  const role = /\(([^)]*)\)/.exec(first)?.[1].trim() || null;
  const name = first.replace(/\([^)]*\)/g, "").replace(/[,\s]+$/, "").trim();
  return name ? { name: name.slice(0, 200), role: role?.slice(0, 200) ?? null } : null;
}
const lower = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

type Known = {
  id: string; name: string; email: string | null; secondaryEmail: string | null; businessEmail: string | null;
  personalEmail: string | null; phoneE164: string | null; phoneNumber: string | null; company: string | null; notes: string | null;
};
const knownSelect = {
  id: true, name: true, email: true, secondaryEmail: true, businessEmail: true, personalEmail: true,
  phoneE164: true, phoneNumber: true, company: true, notes: true,
} as const satisfies Prisma.ContactSelect;

export type OrganizerResult = "matched" | "created" | "ambiguous" | "none" | "kept";
export type OrganizerOutcome = { result: OrganizerResult; contactId: string | null; name: string | null; via?: "email" | "phone" | "name"; note?: string };

/**
 * Find the organizer among the brand's Contacts: email (any of the four), then phone where
 * the names fit, then the same name at the same company. More than one hit is "ambiguous"
 * and is left for a person to pick. Pure, so the matching rules are tested directly.
 */
export function findOrganizer(contacts: Known[], input: { contactName?: string | null; contactEmail?: string | null; contactPhone?: string | null; organization: string }): OrganizerOutcome {
  const email = lower(input.contactEmail);
  const phone = toE164(input.contactPhone);
  const person = researchedPerson(input.contactName)?.name ?? null;
  const pickOne = (hits: Known[], via: OrganizerOutcome["via"]): OrganizerOutcome | null => {
    if (!hits.length) return null;
    if (hits.length > 1) return { result: "ambiguous", contactId: null, name: null, via, note: `${hits.length} Contacts fit by ${via}: ${hits.map((hit) => hit.name).join(", ")}` };
    return { result: "matched", contactId: hits[0].id, name: hits[0].name, via };
  };
  if (email) {
    const found = pickOne(contacts.filter((c) => [c.email, c.secondaryEmail, c.businessEmail, c.personalEmail].some((value) => lower(value) === email)), "email");
    if (found) return found;
  }
  if (phone) {
    const found = pickOne(contacts.filter((c) => (c.phoneE164 === phone || toE164(c.phoneNumber) === phone) && samePerson(person, isPlaceholder(c.name) ? null : c.name)), "phone");
    if (found) return found;
  }
  const name = person ?? placeholderName(input.organization);
  const company = lower(organizerCompany(input.organization));
  const found = pickOne(contacts.filter((c) => lower(c.name) === lower(name) && lower(organizerCompany(c.company ?? "")) === company), "name");
  return found ?? { result: "none", contactId: null, name: null };
}

/** One line per opportunity on the Contact, so anyone can see where it came from. */
function provenance(input: OpportunityInput, today: string) {
  return `Speaking ${today}: ${input.organization}${input.sourceUrl ? ` (${input.sourceUrl})` : ""}`;
}

async function tagSpeaking(tx: Tx, brandId: string, contactId: string) {
  const tag = await tx.contactTag.upsert({
    where: { brandId_key: { brandId, key: SPEAKING_TAG_KEY } },
    create: { brandId, key: SPEAKING_TAG_KEY, label: "Speaking", kind: ContactTagKind.CUSTOM, sortOrder: 110 },
    update: {},
    select: { id: true },
  });
  await tx.contactTagLink.upsert({ where: { contactId_tagId: { contactId, tagId: tag.id } }, create: { contactId, tagId: tag.id }, update: {} });
}

/**
 * Contacts is the one address book (Tom, 2026-12-03). Link the organizer, or add them
 * when the row has a name, email or phone. A matched Contact only gets blanks filled and a
 * provenance line; nothing already there is overwritten. Either way it gets the Speaking tag.
 */
async function linkOrganizer(tx: Tx, brandId: string, contacts: Known[], input: OpportunityInput, today: string): Promise<OrganizerOutcome> {
  const found = findOrganizer(contacts, input);
  const phoneE164 = toE164(input.contactPhone);
  const line = provenance(input, today);
  if (found.result === "matched" && found.contactId) {
    const known = contacts.find((c) => c.id === found.contactId) as Known;
    const fill: Prisma.ContactUpdateInput = {};
    if (!known.email && input.contactEmail && found.via !== "email") fill.email = input.contactEmail;
    if (!known.phoneE164 && phoneE164) { fill.phoneE164 = phoneE164; fill.phoneNumber = known.phoneNumber ?? input.contactPhone ?? null; }
    if (!known.company) fill.company = organizerCompany(input.organization);
    if (!(known.notes ?? "").includes(`: ${input.organization}`)) fill.notes = [known.notes, line].filter(Boolean).join("\n");
    if (Object.keys(fill).length) {
      const updated = await tx.contact.update({ where: { id: known.id }, data: fill, select: knownSelect });
      Object.assign(known, updated);
    }
    await tagSpeaking(tx, brandId, known.id);
    return found;
  }
  if (found.result === "ambiguous") return found;
  const researched = researchedPerson(input.contactName);
  const person = researched?.name ?? null;
  if (!person && !input.contactEmail && !phoneE164) return { result: "none", contactId: null, name: null, note: "No name, email or phone yet: find the organizer" };
  const name = person ?? placeholderName(input.organization);
  const [firstName, lastName] = person ? splitPipeName(person) : [null, null];
  const created = await tx.contact.create({
    data: { brandId, name, firstName, lastName, roleTitle: researched?.role ?? null, email: input.contactEmail ?? null, phoneNumber: input.contactPhone ?? null, phoneE164, company: organizerCompany(input.organization), notes: line },
    select: knownSelect,
  });
  contacts.push(created);
  await tagSpeaking(tx, brandId, created.id);
  return { result: "created", contactId: created.id, name };
}

/**
 * A placeholder organizer ("Unknown Speaker Booker - …") counts as a blank: once research
 * gives a person's name, the same Contact takes it (Tom, 2026-12-03: "a person to talk to").
 * A Contact with a real name is never renamed.
 */
async function namePlaceholder(tx: Tx, contacts: Known[], contactId: string, input: OpportunityInput): Promise<string | null> {
  const known = contacts.find((c) => c.id === contactId);
  const researched = researchedPerson(input.contactName);
  const person = researched?.name ?? null;
  if (!known || !person || !isPlaceholder(known.name)) return known?.name ?? null;
  const [firstName, lastName] = splitPipeName(person);
  const updated = await tx.contact.update({ where: { id: known.id }, data: { name: person, firstName, lastName, ...(researched?.role ? { roleTitle: researched.role } : {}) }, select: knownSelect });
  Object.assign(known, updated);
  return person;
}

function loadContacts(tx: Tx, brandId: string): Promise<Known[]> {
  return tx.contact.findMany({ where: { brandId, isActive: true }, select: knownSelect, orderBy: { createdAt: "asc" } });
}

/** Introduced by: a Contact id, or exactly one Contact with that name. */
function findIntroducer(contacts: Known[], value: string | null | undefined): { id: string | null; name: string | null; problem?: string } {
  const text = (value ?? "").trim();
  if (!text) return { id: null, name: null };
  const byId = contacts.find((c) => c.id === text);
  if (byId) return { id: byId.id, name: byId.name };
  // A full name only: "Giorgio" alone could be anyone.
  const fullName = (name: string) => name.trim().split(/\s+/).length > 1;
  const named = fullName(text) ? contacts.filter((c) => lower(c.name) === lower(text) || (fullName(c.name) && samePerson(text, c.name))) : [];
  if (named.length === 1) return { id: named[0].id, name: named[0].name };
  return { id: null, name: null, problem: named.length ? `Introduced by "${text}": ${named.length} Contacts fit` : `Introduced by "${text}": no Contact found` };
}

function splitInput(input: OpportunityInput) {
  const { introducedBy, ...fields } = input;
  return { introducedBy, fields };
}

/** Create or update one opportunity, linking (or adding) its organizer in Contacts. */
export async function saveOpportunity(context: BrandDataContext, id: string | null, input: OpportunityInput, actor: string, now = new Date()): Promise<string> {
  return withBrandDataTransaction(context, async (tx) => {
    const existing = id ? await tx.speakingOpportunity.findFirst({ where: { id, brandId: context.brandId }, select: { id: true, status: true, contactId: true } }) : null;
    if (id && !existing) throw new Error("That opportunity was not found.");
    const contacts = await loadContacts(tx, context.brandId);
    const { introducedBy, fields } = splitInput(input);
    const introducer = findIntroducer(contacts, introducedBy);
    if (introducer.problem) throw new Error(introducer.problem);
    const contactId = existing?.contactId ?? (await linkOrganizer(tx, context.brandId, contacts, input, firmDateKey(now))).contactId;
    if (existing?.contactId) await namePlaceholder(tx, contacts, existing.contactId, input);
    const data = { ...fields, contactId, introducedById: introducer.id };
    if (existing) {
      await tx.speakingOpportunity.update({ where: { id: existing.id }, data });
      if (existing.status !== input.status) {
        await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: existing.id, kind: "status", note: `Status: ${STATUS_LABEL[input.status]}`, actor } });
      }
      return existing.id;
    }
    const row = await tx.speakingOpportunity.create({ data: { ...data, brandId: context.brandId }, select: { id: true } });
    await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: row.id, kind: "note", note: "Added", actor } });
    return row.id;
  });
}

const sameText = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Once a row is in SWapp, SWapp owns its progress: a re-import fills these only when empty. */
const PROGRESS_FIELDS = ["status", "lastContactAt", "nextFollowUp", "nextAction", "followUpCount", "eventDate", "eventMinutes", "leadsGenerated", "clientsWon", "notes", "recording"] as const;

function isEmpty(value: unknown) {
  return value === null || value === undefined || value === "" || value === 0 || value === "researching" || value === "unknown";
}

/** The update for a re-imported row: research fields from the CSV, progress kept unless empty. */
type StoredInput = Omit<OpportunityInput, "introducedBy">;

export function importUpdate(existing: Record<string, unknown>, input: StoredInput): Partial<StoredInput> {
  const data: Partial<StoredInput> = { ...input };
  for (const field of PROGRESS_FIELDS) {
    if (!isEmpty(existing[field])) delete data[field];
  }
  return data;
}

export type ImportReportRow = {
  line: number; organization: string; action: "add" | "update"; organizer: OrganizerOutcome;
  introducedBy: string | null; problem?: string;
};
export type ImportReport = {
  dryRun: boolean; created: number; updated: number;
  contacts: Record<OrganizerResult, number>;
  rows: ImportReportRow[];
};

class DryRunDone extends Error {
  constructor(readonly report: ImportReport) { super("dry run"); }
}

/**
 * Import rows (Donna's CSV or API): match by id, else organization + city; update matches,
 * add the rest; link or add each organizer in Contacts. A dry run does all of it inside the
 * transaction, then rolls it back, so the report is exactly what a real import would do.
 */
export async function importOpportunities(context: BrandDataContext, rows: ImportRow[], actor: string, options: { dryRun?: boolean; now?: Date } = {}): Promise<ImportReport> {
  const today = firmDateKey(options.now ?? new Date());
  try {
    return await withBrandDataTransaction(context, async (tx) => {
      const existing = await tx.speakingOpportunity.findMany({ where: { brandId: context.brandId }, select: { id: true, organization: true, city: true, contactId: true, ...Object.fromEntries(PROGRESS_FIELDS.map((field) => [field, true])) } as Prisma.SpeakingOpportunitySelect }) as Array<Record<string, unknown> & { id: string; organization: string; city: string | null; contactId: string | null }>;
      const contacts = await loadContacts(tx, context.brandId);
      const report: ImportReport = { dryRun: Boolean(options.dryRun), created: 0, updated: 0, contacts: { matched: 0, created: 0, ambiguous: 0, none: 0, kept: 0 }, rows: [] };
      for (const row of rows) {
        const match = existing.find((item) => row.id && item.id === row.id)
          ?? existing.find((item) => sameText(item.organization, row.input.organization) && sameText(item.city, row.input.city));
        const { introducedBy, fields } = splitInput(row.input);
        const introducer = findIntroducer(contacts, introducedBy);
        const organizer: OrganizerOutcome = match?.contactId
          ? { result: "kept", contactId: match.contactId, name: await namePlaceholder(tx, contacts, match.contactId, row.input) }
          : await linkOrganizer(tx, context.brandId, contacts, row.input, today);
        report.contacts[organizer.result] += 1;
        const links = { contactId: organizer.contactId, ...(introducer.id ? { introducedById: introducer.id } : {}) };
        if (match) {
          await tx.speakingOpportunity.update({ where: { id: match.id }, data: { ...importUpdate(match, fields), ...links } });
          report.updated += 1;
        } else {
          const added = await tx.speakingOpportunity.create({
            data: { ...fields, ...(row.id ? { id: row.id } : {}), brandId: context.brandId, ...links },
            select: { id: true, organization: true, city: true, contactId: true },
          });
          await tx.speakingActivity.create({ data: { brandId: context.brandId, opportunityId: added.id, kind: "imported", note: `Imported (line ${row.line})`, actor } });
          existing.push(added);
          report.created += 1;
        }
        report.rows.push({ line: row.line, organization: row.input.organization, action: match ? "update" : "add", organizer, introducedBy: introducer.name, ...(introducer.problem ? { problem: introducer.problem } : {}) });
      }
      if (options.dryRun) throw new DryRunDone(report);
      return report;
    });
  } catch (error) {
    if (error instanceof DryRunDone) return error.report;
    throw error;
  }
}

/**
 * Log what happened and move the record along. Booking needs the slot, which Tom has
 * already agreed; nothing here contacts anyone.
 */
export async function logActivity(context: BrandDataContext, args: {
  id: string; kind: ActivityKind; note: string | null; nextFollowUp: string | null; nextAction: string | null; eventDate: Date | null; actor: string; now: Date;
}) {
  return withBrandDataTransaction(context, async (tx) => {
    const row = await tx.speakingOpportunity.findFirst({ where: { id: args.id, brandId: context.brandId }, select: { id: true, status: true, followUpCount: true, contactId: true, organization: true, contactName: true, contactEmail: true, contactPhone: true } });
    if (!row) throw new Error("That opportunity was not found.");
    const today = firmDateKey(args.now);
    const data: Prisma.SpeakingOpportunityUpdateInput = {};
    // Logging moves a record forward through the funnel, never back.
    const step = funnelStatus(row);
    if (args.kind === "contacted" || args.kind === "followed_up") {
      if (step === "researching" || step === "contacted") data.status = "contacted";
      data.lastContactAt = today;
      if (args.kind === "followed_up") data.followUpCount = row.followUpCount + 1;
    }
    if (args.kind === "replied") {
      if (step === "researching" || step === "contacted") data.status = "talking";
      data.lastContactAt = today;
    }
    if (args.kind === "booked") {
      if (!args.eventDate) throw new Error("A booked talk needs its date and time.");
      data.status = "booked";
      data.eventDate = args.eventDate;
      if (!row.contactId) {
        const contacts = await loadContacts(tx, context.brandId);
        const { contactId } = await linkOrganizer(tx, context.brandId, contacts, { organization: row.organization, contactName: row.contactName, contactEmail: row.contactEmail, contactPhone: row.contactPhone, sourceUrl: null } as OpportunityInput, today);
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

/** Everyone in Contacts at the organizer's company, e.g. David and Michel at Silver Fox. */
export function listCompanyContacts(context: BrandDataContext, organization: string) {
  const company = organizerCompany(organization);
  return withBrandDataTransaction(context, (tx) => tx.contact.findMany({
    where: { brandId: context.brandId, isActive: true, company: { equals: company, mode: "insensitive" } },
    select: { id: true, name: true, roleTitle: true, email: true, phoneNumber: true, notes: true },
    orderBy: { name: "asc" },
    take: 50,
  }));
}

/** Replace the group's needs (from a call); keys left out are cleared. */
export async function saveNeeds(context: BrandDataContext, id: string, needs: Needs, source: string | null, now = new Date()) {
  return withBrandDataTransaction(context, async (tx) => {
    const changed = await tx.speakingOpportunity.updateMany({
      where: { id, brandId: context.brandId },
      data: { needs: needs as Prisma.InputJsonObject, needsSource: source, needsUpdatedAt: now },
    });
    if (!changed.count) throw new Error("That opportunity was not found.");
  });
}

/**
 * Research about a person goes on their Contact. Only Contacts tagged Speaking can be
 * written this way, so a sales contact is never touched from here.
 */
export async function addContactResearch(context: BrandDataContext, contactId: string, text: string, today: string) {
  return withBrandDataTransaction(context, async (tx) => {
    const contact = await tx.contact.findFirst({
      where: { id: contactId, brandId: context.brandId, tagLinks: { some: { tag: { key: SPEAKING_TAG_KEY } } } },
      select: { id: true, notes: true },
    });
    if (!contact) throw new Error("That Speaking contact was not found.");
    const line = `Research ${today}: ${text.trim()}`;
    await tx.contact.update({ where: { id: contact.id }, data: { notes: [contact.notes, line].filter(Boolean).join("\n") } });
  });
}

/** Contacts for "Introduced by" (a few hundred per brand). */
export function listContactChoices(context: BrandDataContext) {
  return withBrandDataTransaction(context, (tx) => tx.contact.findMany({
    where: { brandId: context.brandId, isActive: true },
    select: { id: true, name: true, company: true },
    orderBy: { name: "asc" },
    take: 2_000,
  }));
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

export async function saveSettings(context: BrandDataContext, data: { weeklyTarget?: number; dailyCallTarget?: number; monthlyContactTarget?: number; bookingUrl?: string | null; newFeedLink?: boolean }) {
  return withBrandDataTransaction(context, async (tx) => {
    const current = await tx.speakingSettings.findUnique({ where: { brandId: context.brandId } });
    const feed = data.newFeedLink ? { feedVersion: (current?.feedVersion ?? 0) + 1, feedUserId: context.actorUserId } : {};
    const { newFeedLink, ...given } = data;
    void newFeedLink;
    const fields = { ...Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)), ...feed };
    return tx.speakingSettings.upsert({ where: { brandId: context.brandId }, create: { brandId: context.brandId, ...fields }, update: fields });
  });
}

/** Presentations tab: Tom's talks, ready ones first, retired last. */
export function listPresentations(context: BrandDataContext) {
  return withBrandDataTransaction(context, (tx) => tx.speakingPresentation.findMany({
    where: { brandId: context.brandId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  }));
}

/**
 * Add or change a talk. With no id, a talk with the same title (any case) is updated
 * instead of duplicated, so Donna's API can send the list again safely.
 */
export async function savePresentation(context: BrandDataContext, id: string | null, input: PresentationInput): Promise<string> {
  return withBrandDataTransaction(context, async (tx) => {
    const existing = id
      ? await tx.speakingPresentation.findFirst({ where: { id, brandId: context.brandId }, select: { id: true } })
      : await tx.speakingPresentation.findFirst({ where: { brandId: context.brandId, title: { equals: input.title, mode: "insensitive" } }, select: { id: true } });
    if (id && !existing) throw new Error("That presentation was not found.");
    if (existing) {
      await tx.speakingPresentation.update({ where: { id: existing.id }, data: input });
      return existing.id;
    }
    const row = await tx.speakingPresentation.create({ data: { ...input, brandId: context.brandId }, select: { id: true } });
    return row.id;
  });
}
