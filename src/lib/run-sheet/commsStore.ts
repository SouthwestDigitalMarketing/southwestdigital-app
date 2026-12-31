import "server-only";

import type { Prisma } from "@prisma/client";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { commsRows, normalizeParty, type ClientParties, type CommEvent } from "./comms";
import type { RunItem } from "./build";
import { namesClient } from "./panes";

type Tx = Prisma.TransactionClient;

/** How far back the Run Sheet looks for an unanswered client message. */
export const COMMS_LOOKBACK_DAYS = 45;

/**
 * Each active client's phones and emails: the engagement's primary and billing contacts and its
 * linked Contact, the business (CustomerAccount) with the client's name and the people on it, and any
 * Contact whose company is the client (Racquel Hursh's record names AAA but is not linked to it).
 * Read in the brand's own data context: Contact, CustomerAccount and CustomerContact sit behind RLS.
 */
export async function loadClientParties(tx: Tx, brandId: string): Promise<ClientParties[]> {
  const [clients, accounts, byCompany] = await Promise.all([
    tx.operationsClient.findMany({
      where: { brandId, active: true },
      select: {
        key: true,
        name: true,
        engagement: {
          select: {
            primaryContactName: true, primaryContactEmail: true, primaryContactPhone: true,
            billingContactName: true, billingContactEmail: true, billingContactPhone: true,
            contact: { select: { name: true, email: true, secondaryEmail: true, businessEmail: true, personalEmail: true, phoneE164: true, phoneNumber: true } },
          },
        },
      },
    }),
    tx.customerAccount.findMany({
      where: { brandId },
      select: {
        name: true, primaryPhone: true, communicationEmail: true, invoicingEmail: true,
        contacts: { select: { contact: { select: { name: true, email: true, secondaryEmail: true, businessEmail: true, personalEmail: true, phoneE164: true, phoneNumber: true } } } },
      },
    }),
    tx.contact.findMany({
      where: { brandId, company: { not: null } },
      select: { company: true, name: true, email: true, secondaryEmail: true, businessEmail: true, personalEmail: true, phoneE164: true, phoneNumber: true },
    }),
  ]);
  const sameName = (a: string, b: string) => namesClient(a, [b]) && namesClient(b, [a]);
  return clients.map((c) => {
    const parties = new Map<string, string>();
    const add = (raw: string | null | undefined, name: string | null | undefined) => {
      const party = normalizeParty(raw);
      // The first name we find for a phone or email wins; "" until we know one.
      if (party && !parties.get(party)) parties.set(party, name?.trim() ?? "");
    };
    const person = (p: { name: string; email: string | null; secondaryEmail: string | null; businessEmail: string | null; personalEmail: string | null; phoneE164: string | null; phoneNumber: string | null }) => {
      for (const raw of [p.phoneE164, p.phoneNumber, p.email, p.secondaryEmail, p.businessEmail, p.personalEmail]) add(raw, p.name);
    };
    const e = c.engagement;
    if (e) {
      add(e.primaryContactEmail, e.primaryContactName);
      add(e.primaryContactPhone, e.primaryContactName);
      add(e.billingContactEmail, e.billingContactName);
      add(e.billingContactPhone, e.billingContactName);
      if (e.contact) person(e.contact);
    }
    for (const account of accounts.filter((a) => sameName(a.name, c.name))) {
      add(account.primaryPhone, null);
      add(account.communicationEmail, null);
      add(account.invoicingEmail, null);
      for (const link of account.contacts) person(link.contact);
    }
    for (const p of byCompany) if (p.company && sameName(p.company, c.name)) person(p);
    return { client: c.name, key: c.key, parties };
  });
}

export async function loadClientEvents(tx: Tx, brandId: string, now: Date): Promise<CommEvent[]> {
  return tx.clientComm.findMany({
    where: { brandId, at: { gte: new Date(now.getTime() - COMMS_LOOKBACK_DAYS * 86_400_000) } },
    select: { channel: true, direction: true, status: true, party: true, at: true, preview: true, ref: true },
    orderBy: { at: "asc" },
  });
}

/** Run Sheet rows for every client in these brands who is waiting on a reply. */
export async function commsRunRows(brandIds: string[], actorUserId: string, now: Date, today: string): Promise<RunItem[]> {
  const rows: RunItem[] = [];
  for (const brandId of brandIds) {
    const context = createBrandDataContext({ brandId, actorUserId });
    const { clients, events } = await withBrandDataTransaction(context, async (tx) => ({
      clients: await loadClientParties(tx, brandId),
      events: await loadClientEvents(tx, brandId, now),
    }));
    // A phone or email with no person's name reads as the client.
    rows.push(...commsRows(clients.map((c) => ({ ...c, parties: new Map([...c.parties].map(([p, n]) => [p, n || c.client])) })), events, today));
  }
  return rows;
}
