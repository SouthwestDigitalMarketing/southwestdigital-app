import "server-only";

import { prisma } from "@/lib/prisma";
import { matchArCustomerToContact } from "@/lib/ar/matchArCustomers";
import { PIPE_PROSPECTS_KEY } from "@/lib/pipe/deals";
import { PLAYBOOK, RECURRING_INVOICE_DUTY } from "./playbook";
import { firmDateKey, onboardingPeriod } from "./schedule";
import { markOpenDealsWon, NOT_INVOICE_LEAD } from "./deals";
import {
  billingMismatches,
  isActiveOn,
  templateMismatches,
  type CheckItem,
  type RecurringTemplateRow,
} from "./serviceRecords";
import { getRecordMrr } from "./serviceRecordsMrr";
import { syncServiceTags } from "./serviceTags";

const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

/**
 * Daily service-records check (concepts/service-records-design § Mismatch
 * check). `billing` is this month's Sales by Customer from Bookkeeping
 * Conroe's QuickBooks (read on ripley with `qb`). With `fix`, agents' fixes
 * run first: tags re-derived from records, and a client with a record that
 * is still an open lead has its deals moved to won. What is left is a list
 * with an owner each; only real gaps (no agreement on file) are Tom's.
 */
export async function runServiceCheck(input: {
  brandId: string;
  month: string;
  billing: { customer: string; amount: number }[];
  fix: boolean;
  now?: Date;
}): Promise<CheckItem[]> {
  const asOf = firmDateKey(input.now ?? new Date());
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: input.brandId }, select: { slug: true } });
  const items: CheckItem[] = [];

  if (input.fix) {
    for (const change of await syncServiceTags(input.brandId)) {
      items.push({
        kind: "tags-synced",
        owner: "agent",
        contactId: change.contactId,
        name: change.name,
        detail: `Tags +${change.add.join(" +") || "-"} -${change.remove.join(" -") || "-"}`,
        fixed: true,
      });
    }
  }

  const rows = await prisma.serviceRecord.findMany({
    where: { brandId: input.brandId },
    select: {
      contactId: true,
      product: true,
      basis: true,
      feeAmount: true,
      startDate: true,
      endDate: true,
      paidThrough: true,
      contact: { select: { name: true } },
    },
  });
  const records = rows.map((r) => ({
    contactId: r.contactId,
    contactName: r.contact.name,
    product: r.product,
    basis: r.basis,
    feeAmount: r.feeAmount === null ? null : Number(r.feeAmount),
    startDate: day(r.startDate)!,
    endDate: day(r.endDate),
    paidThrough: day(r.paidThrough),
  }));

  const contacts = await billingContacts(input.brandId);
  const billing = input.billing.map((row) => ({ ...row, contactId: matchArCustomerToContact(row.customer, contacts) }));
  items.push(...billingMismatches({ month: input.month, asOf, billing, records }));

  // Clients (a record active or starting) still sitting as open leads.
  const clientIds = [...new Set(records.filter((r) => isActiveOn(r, asOf) || r.startDate > asOf).map((r) => r.contactId))];
  const deals = await prisma.pipelineItem.findMany({
    where: {
      isActive: true,
      pipeline: { brandId: input.brandId, key: PIPE_PROSPECTS_KEY },
      lead: { contacts: { some: { contactId: { in: clientIds.length ? clientIds : ["-"] } } }, ...NOT_INVOICE_LEAD },
    },
    select: { id: true, stage: { select: { key: true } }, lead: { select: { contacts: { select: { contactId: true } } } } },
  });
  const leadTagged = new Set(
    (
      await prisma.contactTagLink.findMany({
        where: { contactId: { in: clientIds.length ? clientIds : ["-"] }, tag: { key: "lead" } },
        select: { contactId: true },
      })
    ).map((l) => l.contactId),
  );
  const nameOf = new Map(records.map((r) => [r.contactId, r.contactName]));
  const actorUserId = process.env.PIPE_API_ACTOR_USER_ID?.trim() ?? "";
  for (const contactId of clientIds) {
    const mine = deals.filter((d) => d.lead.contacts.some((c) => c.contactId === contactId));
    const open = mine.filter((d) => d.stage.key !== "won" && d.stage.key !== "lost").length;
    const won = mine.filter((d) => d.stage.key === "won").length;
    if (open || leadTagged.has(contactId)) {
      let fixed = false;
      if (input.fix && actorUserId) {
        await markOpenDealsWon({ brandId: input.brandId, brandSlug: brand.slug, contactId, actorUserId, paidAt: null, signedAt: null });
        fixed = true;
      }
      items.push({
        kind: "open-lead",
        owner: "agent",
        contactId,
        name: nameOf.get(contactId) ?? contactId,
        detail: `Has a service record but ${open} open deal${open === 1 ? "" : "s"}${leadTagged.has(contactId) ? " and the lead tag" : ""}${fixed ? "; moved to won" : ""}`,
        fixed,
      });
    }
    if (won > 1) {
      items.push({
        kind: "duplicate-won",
        owner: "kassad",
        contactId,
        name: nameOf.get(contactId) ?? contactId,
        detail: `${won} won deals for one client`,
      });
    }
  }

  // Tags and records that still disagree after the sync.
  for (const m of (await getRecordMrr(input.brandId, input.now)).mismatches) {
    const handTag = m.problem.startsWith("Recurring service tag");
    items.push({ kind: handTag ? "tag-no-record" : "record-no-tag", owner: handTag ? "tom" : "agent", contactId: m.id, name: m.name, detail: m.problem });
  }
  return items;
}

/**
 * Names a QuickBooks customer in our books can match, per contact, for
 * matchArCustomerToContact. A contact answers to its own name, company and
 * the business names on its engagements, since the customer is usually the
 * business ("RODAN PROPERTIES, LLC" for contact Dan Ruiz). When a service
 * record names the customer (qboCustomer), that name is the only one: an
 * invoice to any other customer is not this client's bill.
 */
export async function billingContacts(brandId: string): Promise<{ id: string; name: string; company: string | null }[]> {
  const named = await prisma.serviceRecord.findMany({
    where: { brandId, qboCustomer: { not: null } },
    select: { contactId: true, qboCustomer: true },
  });
  const fixed = new Map<string, Set<string>>();
  for (const r of named) fixed.set(r.contactId, (fixed.get(r.contactId) ?? new Set()).add(r.qboCustomer!));
  const people = await prisma.contact.findMany({
    where: { brandId, isActive: true },
    select: { id: true, name: true, company: true, engagements: { select: { clientLegalName: true, clientName: true } } },
  });
  return people.flatMap((c) => {
    const names = fixed.get(c.id);
    if (names) return [...names].map((name) => ({ id: c.id, name, company: null }));
    return [
      { id: c.id, name: c.name, company: c.company },
      ...c.engagements
        .flatMap((e) => [e.clientLegalName, e.clientName])
        .filter((n) => n.trim())
        .map((n) => ({ id: c.id, name: n, company: null })),
    ];
  });
}

export type RecurringTemplateInput = Omit<RecurringTemplateRow, "contactId">;

/**
 * The recurring-template pre-check (board 9a590f1cdbd9 #6/#7). `templates`
 * are Bookkeeping Conroe's QuickBooks recurring transactions (read on ripley
 * with `qb recurring`). Returns what is wrong for each monthly client before
 * `month` starts, and posts the onboarding step "recurring invoice set up"
 * for each onboarding client whose template passed: that step is done only
 * here, never by hand.
 */
export async function runRecurringCheck(input: {
  brandId: string;
  month: string;
  templates: RecurringTemplateInput[];
  now?: Date;
}): Promise<{ items: CheckItem[]; onboarding: { client: string; template: string; evidenceId: string }[] }> {
  const rows = await prisma.serviceRecord.findMany({
    where: { brandId: input.brandId, basis: "monthly" },
    select: {
      contactId: true,
      engagementId: true,
      basis: true,
      feeAmount: true,
      startDate: true,
      endDate: true,
      paidThrough: true,
      contact: { select: { name: true, email: true } },
    },
  });
  const records = rows.map((r) => ({
    contactId: r.contactId,
    contactName: r.contact.name,
    contactEmail: r.contact.email,
    basis: r.basis,
    feeAmount: r.feeAmount === null ? null : Number(r.feeAmount),
    startDate: day(r.startDate)!,
    endDate: day(r.endDate),
    paidThrough: day(r.paidThrough),
  }));
  const contacts = await billingContacts(input.brandId);
  const templates = input.templates.map((t) => ({
    ...t,
    contactId: t.customerName ? matchArCustomerToContact(t.customerName, contacts) : null,
  }));
  const { items, ok } = templateMismatches({ month: input.month, templates, records });

  const onboarding: { client: string; template: string; evidenceId: string }[] = [];
  const duty = PLAYBOOK.find((d) => d.id === RECURRING_INVOICE_DUTY)!;
  const clients = await prisma.operationsClient.findMany({
    where: { brandId: input.brandId, active: true, stage: "onboarding", wonOn: { not: null }, engagementId: { not: null } },
    select: { id: true, key: true, wonOn: true, engagementId: true },
  });
  for (const client of clients) {
    const contactId = rows.find((r) => r.engagementId === client.engagementId)?.contactId;
    const template = contactId ? ok.get(contactId) : undefined;
    if (!template) continue;
    const sourceEventId = `recurring-template:${client.key}:${template.id}`;
    const existing = await prisma.operationsEvidence.findUnique({
      where: { brandId_sourceEventId: { brandId: input.brandId, sourceEventId } },
      select: { id: true },
    });
    const evidence =
      existing ??
      (await prisma.operationsEvidence.create({
        data: {
          brandId: input.brandId,
          dutyId: duty.id,
          operationsClientId: client.id,
          period: new Date(`${onboardingPeriod(duty, day(client.wonOn)!)}T00:00:00Z`),
          status: "done",
          summary: `Recurring invoice template "${template.name || template.id}" found: ${template.customerName}, $${template.total}/mo, next ${template.nextDate}`,
          sourceRef: `qbo-recurring:${template.id}`,
          reportedBy: "recurring-check",
          sourceEventId,
          occurredAt: input.now ?? new Date(),
        },
        select: { id: true },
      }));
    if (!existing) onboarding.push({ client: client.key, template: template.name || template.id, evidenceId: evidence.id });
  }
  return { items, onboarding };
}
