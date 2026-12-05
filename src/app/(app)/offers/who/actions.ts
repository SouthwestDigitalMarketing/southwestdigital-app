"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { BrandStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { requireQuoteStaffOrThrow } from "@/lib/quotes/access";
import { contactSearchWhere } from "@/lib/contacts/query";
import { parseEmailOrThrow } from "@/lib/email";
import { parseSubmittedPhone } from "@/lib/phone";
import { isOfferKindKey, type OfferKindKey } from "@/lib/quotes/kinds";
import { materializeProposalCatalog } from "@/lib/quotes/materializeProposalCatalog";
import { materializeAgreementTemplate } from "@/lib/agreements/materialize";
import { getSchemaCapabilities } from "@/lib/database/schemaCapabilities";
import { ensureQuoteEngagement } from "@/lib/engagements/fromOffer";
import { assertQuoteNotFrozen, isQuoteFrozen, quoteFreezeSelect } from "@/lib/quotes/isQuoteFrozen";
import { lockQuoteMutation, QuoteMutationConflictError } from "@/lib/quotes/mutationLock";
import { resolveBrandProposalOrigin } from "@/lib/quotes/acceptedCopy";
import {
  buildProposalUrls,
  snapshotsDiffer,
  type OfferBuilderState,
  type OfferLiveStatus,
} from "@/lib/quotes/offerLiveStatus";
import { quoteClientDetailsFromSnapshot, quoteContactSummaryFromSnapshot } from "@/lib/quotes/clientInfo";
import {
  catalogDiscountWhereForQuote,
  expiresAtForQuotePublish,
  resolveQuoteExpiresAtForWrite,
} from "@/lib/quotes/quoteExpiresAt";
import { supersedeReplacedQuoteOnWrite } from "@/lib/quotes/supersedeReplaced";
import { snapshotWithPromoStamp } from "@/lib/quotes/proposalValidity";
import { applyTagPipelineAutomation } from "@/lib/contacts/automation";
import { assertBuilderSaveKeepsOffer } from "@/lib/quotes/builderEraseGuard";

export type OfferAudienceContact = {
  id: string;
  name: string;
  email: string | null;
  company: string | null;
  roleTitle: string | null;
  phoneE164: string | null;
};

const CONTACT_SELECT = {
  id: true,
  name: true,
  email: true,
  company: true,
  roleTitle: true,
  phoneE164: true,
} as const;

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function ids(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .filter(
      (value): value is string =>
        typeof value === "string" && value.trim().length > 0,
    );
}

function asJsonObject(value: unknown): Prisma.InputJsonObject {
  try {
    const parsed: unknown = JSON.parse(JSON.stringify(value));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Offer data must be a JSON object.");
    }
    return parsed as Prisma.InputJsonObject;
  } catch (error) {
    if (error instanceof Error && error.message === "Offer data must be a JSON object.") throw error;
    throw new Error("Offer data could not be saved.");
  }
}

async function ensureExclusiveQuoteClient(
  tx: Prisma.TransactionClient,
  input: {
    brandId: string;
    quoteId: string;
    clientId: string;
    snapshot: unknown;
    fallbackClient: { name: string; email: string; company: string | null };
  },
) {
  const clientData = quoteClientDetailsFromSnapshot(input.snapshot, input.fallbackClient);
  const usage = await tx.quote.count({ where: { clientId: input.clientId } });

  if (usage > 1) {
    const cloned = await tx.quoteClient.create({
      data: {
        brandId: input.brandId,
        name: clientData.name,
        email: clientData.email,
        company: clientData.company,
      },
      select: { id: true },
    });

    await tx.quote.update({
      where: { id: input.quoteId },
      data: { clientId: cloned.id },
    });

    return cloned.id;
  }

  await tx.quoteClient.update({
    where: { id: input.clientId },
    data: clientData,
  });

  return input.clientId;
}

export async function searchOfferContactsAction(
  query: string,
  tagIds: string[] = [],
): Promise<OfferAudienceContact[]> {
  const { brand, dataContext } = await requireQuoteStaffOrThrow();
  return withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findMany({
    where: contactSearchWhere({
      brandId: brand.id,
      q: query.trim(),
      status: "active",
      tagIds,
    }),
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 80,
    select: CONTACT_SELECT,
  }));
}

export async function createOfferAudienceContactAction(formData: FormData): Promise<OfferAudienceContact> {
  const { session, brand, isPlatformOperator, dataContext } = await requireQuoteStaffOrThrow();
  const firstName = clean(formData.get("firstName"));
  const lastName = clean(formData.get("lastName"));
  if (!firstName || !lastName) throw new Error("First and last name are required.");

  const name = `${firstName} ${lastName}`.replace(/\s+/g, " ").trim();
  const email = parseEmailOrThrow(clean(formData.get("email")));
  const company = clean(formData.get("company")) || null;
  const roleTitle = clean(formData.get("roleTitle")) || null;
  const notes = clean(formData.get("notes")) || null;
  const phoneE164 = parseSubmittedPhone(clean(formData.get("phone")));
  const tagIds = ids(formData, "tagIds");
  const clientIds = ids(formData, "clientIds");
  const relatedBrandIds = ids(formData, "relatedBrandIds");

  if (email) {
    const existing = await withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findFirst({
      where: { brandId: brand.id, email },
      select: { id: true },
    }));
    if (existing) throw new Error("A contact with this email already exists.");
  }

  const [tags, clients, relatedBrands] = await Promise.all([
    tagIds.length
      ? prisma.contactTag.findMany({
          where: { id: { in: tagIds }, brandId: brand.id, isActive: true },
          select: { id: true },
        })
      : Promise.resolve([]),
    clientIds.length
      ? prisma.ticketClient.findMany({
          where: { id: { in: clientIds }, brandId: brand.id, isActive: true },
          select: { id: true },
        })
      : Promise.resolve([]),
    relatedBrandIds.length && isPlatformOperator
      ? prisma.brand.findMany({
          where: { id: { in: relatedBrandIds }, status: BrandStatus.ACTIVE },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const contact = await withBrandDataTransaction(dataContext, (transaction) => transaction.contact.create({
    data: {
      brandId: brand.id,
      name,
      firstName,
      lastName,
      email,
      company,
      roleTitle,
      notes,
      phoneE164,
      isActive: true,
      tagLinks: tags.length
        ? { create: tags.map((tag) => ({ tagId: tag.id })) }
        : undefined,
      clientLinks: clients.length
        ? { create: clients.map((client) => ({ clientId: client.id })) }
        : undefined,
      brandLinks: relatedBrands.length
        ? {
            create: relatedBrands.map((relatedBrand) => ({
              relatedBrandId: relatedBrand.id,
            })),
          }
        : undefined,
    },
    select: CONTACT_SELECT,
  }));

  for (const tag of tags) {
    await applyTagPipelineAutomation({
      brandId: brand.id,
      actorUserId: session.user.id,
      contactId: contact.id,
      tagId: tag.id,
    });
  }

  revalidatePath("/contacts");
  revalidatePath("/offers");
  revalidatePath("/pipeline");
  return contact;
}

export async function syncOfferContactsAction(payload: {
  companyName: string;
  people: Array<{
    contactId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    roleTitle: string;
  }>;
}) {
  const { brand, dataContext } = await requireQuoteStaffOrThrow();
  const companyName = payload.companyName.trim();

  for (const person of payload.people) {
    const contactId = person.contactId.trim();
    if (!contactId) continue;

    const existing = await withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findFirst({
      where: { id: contactId, brandId: brand.id },
      select: { id: true },
    }));
    if (!existing) continue;

    const firstName = person.firstName.trim();
    const lastName = person.lastName.trim();
    const email = parseEmailOrThrow(person.email);
    const phone = person.phone.trim() ? parseSubmittedPhone(person.phone.trim()) : null;
    const roleTitle = person.roleTitle.trim();

    await withBrandDataTransaction(dataContext, (transaction) => transaction.contact.update({
      where: { id: contactId },
      data: {
        ...(firstName && lastName
          ? { firstName, lastName, name: `${firstName} ${lastName}`.replace(/\s+/g, " ").trim() }
          : {}),
        ...(email ? { email } : {}),
        ...(phone ? { phoneE164: phone } : {}),
        ...(companyName ? { company: companyName } : {}),
        ...(roleTitle ? { roleTitle } : {}),
      },
    }));
  }

  revalidatePath("/contacts");
}

function offerSlug(name: string) {
  const clientPart = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20) || "offer";
  const datePart = new Date().toISOString().slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${clientPart}-${datePart}-${rand}`;
}

export async function startOfferDraftAction(kind: OfferKindKey, contactIds: string[]) {
  const { brand, dataContext } = await requireQuoteStaffOrThrow();
  if (!isOfferKindKey(kind)) throw new Error("Unknown offer type.");
  const ids = [...new Set(contactIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) throw new Error("Select at least one contact.");

  const contacts = await withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findMany({
    where: { brandId: brand.id, id: { in: ids } },
    select: { id: true, name: true, email: true, company: true },
  }));
  if (contacts.length === 0) throw new Error("Contact not found.");

  const ordered = ids
    .map((id) => contacts.find((contact) => contact.id === id))
    .filter((contact): contact is NonNullable<typeof contact> => Boolean(contact));
  const primary = ordered[0];
  const email = (primary.email ?? "").trim().toLowerCase() || `${primary.id}@contacts.local`;
  const client = await prisma.quoteClient.create({
    data: {
      brandId: brand.id,
      name: primary.name,
      email,
      company: primary.company,
    },
    select: { id: true },
  });

  const quote = await prisma.quote.create({
    data: {
      brandId: brand.id,
      slug: offerSlug(primary.name),
      clientId: client.id,
      kind,
      status: "draft",
      snapshotJson: {
        kind,
        contactIds: ordered.map((contact) => contact.id),
      },
    },
    select: { id: true },
  });

  revalidatePath("/offers");
  return { offerId: quote.id };
}

export async function saveOfferDraftAction(
  offerId: string,
  state: { contactInfo?: unknown; assessment?: unknown; pricing?: unknown; isTestProposal?: boolean },
) {
  const { brand } = await requireQuoteStaffOrThrow();
  const existing = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: {
      id: true,
      ...quoteFreezeSelect,
      snapshotJson: true,
      kind: true,
      clientId: true,
      client: { select: { name: true, email: true, company: true } },
    },
  });
  if (!existing) throw new Error("Offer not found.");
  assertQuoteNotFrozen(existing);
  if (existing.status === "archived") throw new Error("This offer is archived.");
  // 2026-12-05 incident guard: never blank a populated offer (builderEraseGuard).
  assertBuilderSaveKeepsOffer(existing.snapshotJson, state);

  const previous =
    existing.snapshotJson && typeof existing.snapshotJson === "object"
      ? (existing.snapshotJson as Record<string, unknown>)
      : {};
  const catalogAssessment = await materializeProposalCatalog(
    brand.id,
    state.assessment ?? previous.assessment,
  );
  const assessment = await materializeAgreementTemplate(brand.id, catalogAssessment);
  const snapshot = asJsonObject({
    ...previous,
    kind: existing.kind,
    contactInfo: state.contactInfo ?? previous.contactInfo,
    assessment,
    pricing: state.pricing ?? previous.pricing,
    isTestProposal: state.isTestProposal ?? previous.isTestProposal,
  });

  await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, existing.id, "edit");
    const clientId = await ensureExclusiveQuoteClient(tx, {
      brandId: brand.id,
      quoteId: existing.id,
      clientId: existing.clientId,
      snapshot,
      fallbackClient: existing.client,
    });

    await tx.quote.update({
      where: { id: existing.id },
      data: { clientId, snapshotJson: snapshot },
    });
  });

  revalidatePath("/offers");
  revalidatePath(`/offers/${existing.id}`);
}

// --- Spec 11 live-as-you-build core (owner A) ---

type BuilderQuoteRow = {
  id: string;
  kind: string;
  clientId: string;
  snapshotJson: unknown;
  client: { name: string; email: string; company: string | null };
};

async function materializeBuilderSnapshot(
  brandId: string,
  existing: Pick<BuilderQuoteRow, "kind" | "snapshotJson">,
  state: OfferBuilderState,
  freezeApplicability: boolean,
) {
  const previous =
    existing.snapshotJson && typeof existing.snapshotJson === "object"
      ? (existing.snapshotJson as Record<string, unknown>)
      : {};
  const catalogAssessment = await materializeProposalCatalog(
    brandId,
    state.assessment ?? previous.assessment,
    freezeApplicability ? { freezeApplicability: true } : undefined,
  );
  const assessment = await materializeAgreementTemplate(brandId, catalogAssessment);
  return asJsonObject({
    ...previous,
    kind: existing.kind,
    contactInfo: state.contactInfo ?? previous.contactInfo,
    assessment,
    pricing: state.pricing ?? previous.pricing,
    isTestProposal: state.isTestProposal ?? previous.isTestProposal,
  });
}

async function frozenOfferStatus(brandId: string, publicToken: string | null): Promise<OfferLiveStatus> {
  if (!publicToken) return { state: "frozen", clientUrl: null, staffUrl: null };
  const { origin } = await resolveBrandProposalOrigin(brandId);
  const { clientUrl, staffUrl } = buildProposalUrls(origin, publicToken);
  return { state: "frozen", clientUrl, staffUrl };
}

function isFrozenConflict(error: unknown): boolean {
  return error instanceof QuoteMutationConflictError && /frozen/i.test(error.message);
}

/** Latest published baseline: newest revision snapshot, else publishedSnapshotJson. */
async function publishedBaseline(input: {
  brandId: string;
  quoteId: string;
  quoteRevisions: boolean;
  publishedSnapshotJson: unknown;
}): Promise<{ version: number; baseline: unknown }> {
  if (input.quoteRevisions) {
    const latest = await prisma.quoteRevision.findFirst({
      where: { brandId: input.brandId, quoteId: input.quoteId },
      orderBy: { version: "desc" },
      select: { version: true, snapshotJson: true },
    });
    if (latest) return { version: latest.version, baseline: latest.snapshotJson };
  }
  return { version: 1, baseline: input.publishedSnapshotJson };
}

/**
 * Send/system stamps live on the stored snapshot. A draft save built from a
 * stale pre-tx read must not clobber the newer values a send already stored
 * (a promo restamp — or clear — and the finished send claim). Staff-editable
 * keys still come from the materialized draft; only these keys are pinned to
 * the locked row.
 */
const SEND_STAMP_KEYS = ["proposalPromoExpiresAt", "proposalSendClaim"] as const;

function preserveSendStamps(
  freshSnapshot: unknown,
  snapshot: Prisma.InputJsonObject,
): Prisma.InputJsonObject {
  if (!freshSnapshot || typeof freshSnapshot !== "object" || Array.isArray(freshSnapshot)) {
    return snapshot;
  }
  const fresh = freshSnapshot as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...(snapshot as Record<string, unknown>) };
  for (const key of SEND_STAMP_KEYS) {
    if (key in fresh) merged[key] = fresh[key];
  }
  return merged as Prisma.InputJsonObject;
}

async function writePublishedDraftBody(
  tx: Prisma.TransactionClient,
  input: {
    brandId: string;
    quoteId: string;
    clientId: string;
    fallbackClient: { name: string; email: string; company: string | null };
    snapshot: Prisma.InputJsonObject;
    publicToken: string;
    publishedAt: Date;
    quoteRevisions: boolean;
    quoteEngagement: boolean;
  },
): Promise<number> {
  const clientId = await ensureExclusiveQuoteClient(tx, {
    brandId: input.brandId,
    quoteId: input.quoteId,
    clientId: input.clientId,
    snapshot: input.snapshot,
    fallbackClient: input.fallbackClient,
  });
  let version = 1;
  if (input.quoteRevisions) {
    const latest = await tx.quoteRevision.findFirst({
      where: { brandId: input.brandId, quoteId: input.quoteId },
      orderBy: { version: "desc" },
      select: { id: true, version: true },
    });
    if (latest) {
      // Pre-send saves never mint revisions: the single draft revision is
      // updated in place (the public page reads the latest revision first).
      version = latest.version;
      await tx.quoteRevision.update({
        where: { id: latest.id },
        data: { snapshotJson: input.snapshot, publishedAt: input.publishedAt },
      });
    } else {
      await tx.quoteRevision.create({
        data: {
          brandId: input.brandId,
          quoteId: input.quoteId,
          version: 1,
          snapshotJson: input.snapshot,
          publishedAt: input.publishedAt,
        },
      });
    }
  }
  await tx.quote.update({
    where: { id: input.quoteId },
    data: {
      clientId,
      snapshotJson: input.snapshot,
      publishedSnapshotJson: input.snapshot,
      publicToken: input.publicToken,
      publishedAt: input.publishedAt,
      lastActivityAt: input.publishedAt,
    },
  });
  if (input.quoteEngagement) {
    await ensureQuoteEngagement({
      brandId: input.brandId,
      quoteId: input.quoteId,
      snapshot: {
        contactInfo: input.snapshot.contactInfo,
        assessment: input.snapshot.assessment,
        isTestProposal: input.snapshot.isTestProposal,
      },
    }, tx);
  }
  return version;
}

/**
 * Spec-11 autosave entry point. Same input as saveOfferDraftAction.
 * Unsent + unfrozen: every save is live (token created once, both snapshots
 * written, publishedAt reset, revision 1 created once then updated in
 * place). Sent: draft only. Frozen: quiet `{state:"frozen"}`, zero writes.
 *
 * The branch decision is re-read INSIDE the transaction after the row lock:
 * a pre-send save in flight across a send takes the sent branch (draft only,
 * never overwriting the stamped send), and a quote frozen meanwhile returns
 * frozen with no writes. Save and send paths take the same row lock, so the
 * two serialize.
 */
export async function saveOfferBuilderStateAction(
  offerId: string,
  state: OfferBuilderState,
): Promise<OfferLiveStatus> {
  const { brand } = await requireQuoteStaffOrThrow();
  const existing = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: {
      id: true,
      ...quoteFreezeSelect,
      status: true,
      kind: true,
      clientId: true,
      snapshotJson: true,
      publishedSnapshotJson: true,
      publicToken: true,
      publishedAt: true,
      firstSentAt: true,
      client: { select: { name: true, email: true, company: true } },
    },
  });
  if (!existing) throw new Error("Offer not found.");
  if (existing.status === "archived") throw new Error("This offer is archived.");
  if (isQuoteFrozen(existing)) return frozenOfferStatus(brand.id, existing.publicToken);
  // INCIDENT 2026-12-05: a browser with no local draft autosaved empty
  // builder defaults over a populated offer and republished them. Refuse
  // that shape of write outright: no draft write, no publish. The header
  // shows the thrown error as a failed save. Re-checked against the locked
  // row inside the transaction below.
  assertBuilderSaveKeepsOffer(existing.snapshotJson, state);

  // Sent-draft saves materialize exactly like publish (freezeApplicability),
  // so an unchanged post-send save compares equal to its baseline instead of
  // differing in the applicability keys publish adds.
  const snapshot = await materializeBuilderSnapshot(brand.id, existing, state, true);
  const { origin } = await resolveBrandProposalOrigin(brand.id);
  const { quoteRevisions, quoteEngagement } = await getSchemaCapabilities();

  type Outcome =
    | {
        branch: "published";
        version: number;
        publishedAt: Date;
        publicToken: string;
        firstSentAt: Date | null;
      }
    | { branch: "unlinked" }
    | {
        branch: "draft";
        publishedAt: Date;
        publicToken: string;
        firstSentAt: Date;
        publishedSnapshotJson: unknown;
        draftSnapshot: Prisma.InputJsonObject;
      };
  let outcome: Outcome;
  try {
    outcome = await prisma.$transaction(async (tx): Promise<Outcome> => {
      await lockQuoteMutation(tx, brand.id, existing.id, existing.firstSentAt !== null ? "edit" : "publish");
      const fresh = await tx.quote.findFirst({
        where: { id: existing.id },
        select: {
          ...quoteFreezeSelect,
          status: true,
          firstSentAt: true,
          publicToken: true,
          publishedAt: true,
          snapshotJson: true,
          publishedSnapshotJson: true,
        },
      });
      if (!fresh) throw new Error("Offer not found.");
      // Same 2026-12-05 guard against the locked row (another save may have
      // landed between the first read and the lock).
      assertBuilderSaveKeepsOffer(fresh.snapshotJson, state);
      // lockQuoteMutation re-read this row and refused frozen ones; a send
      // that landed between our first read and the lock shows up here.

      // Published before but the link is gone (revoked, or archived and
      // restored): save the draft only and stay unlinked. Autosave must never
      // quietly re-open a revoked link or push an unreviewed draft to it.
      if (!fresh.publicToken && fresh.publishedAt) {
        const draftSnapshot = fresh.firstSentAt ? preserveSendStamps(fresh.snapshotJson, snapshot) : snapshot;
        const clientId = await ensureExclusiveQuoteClient(tx, {
          brandId: brand.id,
          quoteId: existing.id,
          clientId: existing.clientId,
          snapshot: draftSnapshot,
          fallbackClient: existing.client,
        });
        await tx.quote.update({
          where: { id: existing.id },
          data: { clientId, snapshotJson: draftSnapshot as Prisma.InputJsonValue },
        });
        return { branch: "unlinked" };
      }

      // Unsent: every save publishes. A sent quote that was never published
      // (legacy direct send) recovers by publishing the draft once. New send
      // paths publish first, so that second case is a backstop.
      if (!fresh.firstSentAt || !fresh.publishedAt) {
        const publishedAt = new Date();
        // Concurrent first saves reuse the token the winner already stored.
        const publicToken = fresh.publicToken ?? randomBytes(32).toString("base64url");
        const stamped = fresh.firstSentAt ? preserveSendStamps(fresh.snapshotJson, snapshot) : snapshot;
        const version = await writePublishedDraftBody(tx, {
          brandId: brand.id,
          quoteId: existing.id,
          clientId: existing.clientId,
          fallbackClient: existing.client,
          snapshot: stamped,
          publicToken,
          publishedAt,
          quoteRevisions,
          quoteEngagement,
        });
        return { branch: "published", version, publishedAt, publicToken, firstSentAt: fresh.firstSentAt };
      }

      // Sent (now, or all along): draft only. The locked row's send stamps
      // win over the stale read, so this save cannot clobber them — and the
      // published copy is never touched.
      const draftSnapshot = preserveSendStamps(fresh.snapshotJson, snapshot);
      const clientId = await ensureExclusiveQuoteClient(tx, {
        brandId: brand.id,
        quoteId: existing.id,
        clientId: existing.clientId,
        snapshot: draftSnapshot,
        fallbackClient: existing.client,
      });
      await tx.quote.update({
        where: { id: existing.id },
        data: { clientId, snapshotJson: draftSnapshot as Prisma.InputJsonValue },
      });
      // Unreachable: a null token with publishedAt set returned "unlinked" above,
      // and a null publishedAt published above. Narrows the type for TS.
      if (!fresh.publicToken) throw new Error("Offer link state changed; try again.");
      return {
        branch: "draft",
        publishedAt: fresh.publishedAt,
        publicToken: fresh.publicToken,
        firstSentAt: fresh.firstSentAt,
        publishedSnapshotJson: fresh.publishedSnapshotJson,
        draftSnapshot,
      };
    });
  } catch (error) {
    if (isFrozenConflict(error)) return frozenOfferStatus(brand.id, existing.publicToken);
    throw error;
  }

  if (outcome.branch === "unlinked") {
    revalidatePath("/offers");
    revalidatePath(`/offers/${existing.id}`);
    return { state: "new", linkRevoked: true };
  }

  if (outcome.branch === "published") {
    const { clientUrl, staffUrl } = buildProposalUrls(origin, outcome.publicToken);
    revalidatePath("/offers");
    revalidatePath(`/offers/${existing.id}`);
    revalidatePath(`/proposal/${outcome.publicToken}`);
    if (outcome.firstSentAt) {
      return {
        state: "sent",
        publishedAt: outcome.publishedAt.toISOString(),
        version: outcome.version,
        clientUrl,
        staffUrl,
        firstSentAt: outcome.firstSentAt.toISOString(),
        draftDiffers: false,
      };
    }
    return {
      state: "live",
      publishedAt: outcome.publishedAt.toISOString(),
      version: outcome.version,
      clientUrl,
      staffUrl,
    };
  }

  const { version, baseline } = await publishedBaseline({
    brandId: brand.id,
    quoteId: existing.id,
    quoteRevisions,
    publishedSnapshotJson: outcome.publishedSnapshotJson,
  });
  const { clientUrl, staffUrl } = buildProposalUrls(origin, outcome.publicToken);
  revalidatePath("/offers");
  revalidatePath(`/offers/${existing.id}`);
  return {
    state: "sent",
    publishedAt: outcome.publishedAt.toISOString(),
    version,
    clientUrl,
    staffUrl,
    firstSentAt: outcome.firstSentAt.toISOString(),
    draftDiffers: snapshotsDiffer(outcome.draftSnapshot, baseline),
  };
}

/** Read-only status for headers/detail/finalize. Never writes. */
export async function getOfferLiveStatusAction(offerId: string): Promise<OfferLiveStatus> {
  const { brand } = await requireQuoteStaffOrThrow();
  const quote = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: {
      id: true,
      ...quoteFreezeSelect,
      status: true,
      snapshotJson: true,
      publishedSnapshotJson: true,
      publicToken: true,
      publishedAt: true,
      firstSentAt: true,
    },
  });
  if (!quote) throw new Error("Offer not found.");
  if (quote.status === "archived") throw new Error("This offer is archived.");
  if (isQuoteFrozen(quote)) return frozenOfferStatus(brand.id, quote.publicToken);
  if (!quote.publicToken && quote.publishedAt) return { state: "new", linkRevoked: true };
  if (!quote.publicToken || !quote.publishedAt) return { state: "new" };
  const { origin } = await resolveBrandProposalOrigin(brand.id);
  const { clientUrl, staffUrl } = buildProposalUrls(origin, quote.publicToken);
  const publishedAt = quote.publishedAt.toISOString();
  const { quoteRevisions } = await getSchemaCapabilities();
  const { version, baseline } = await publishedBaseline({
    brandId: brand.id,
    quoteId: quote.id,
    quoteRevisions,
    publishedSnapshotJson: quote.publishedSnapshotJson,
  });
  if (!quote.firstSentAt) return { state: "live", publishedAt, version, clientUrl, staffUrl };
  return {
    state: "sent",
    publishedAt,
    version,
    clientUrl,
    staffUrl,
    firstSentAt: quote.firstSentAt.toISOString(),
    draftDiffers: snapshotsDiffer(quote.snapshotJson, baseline),
  };
}

export async function publishOfferChangesAction(
  offerId: string,
  state: { contactInfo?: unknown; assessment?: unknown; pricing?: unknown; isTestProposal?: boolean },
) {
  const { brand } = await requireQuoteStaffOrThrow();
  const existing = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: {
      id: true,
      ...quoteFreezeSelect,
      snapshotJson: true,
      kind: true,
      firstSentAt: true,
      publicToken: true,
      clientId: true,
      client: { select: { name: true, email: true, company: true } },
    },
  });
  if (!existing) throw new Error("Offer not found.");
  assertQuoteNotFrozen(existing);
  if (existing.status === "archived") throw new Error("This offer is archived.");
  // "Update client's proposal" is for sent quotes: the only caller (the
  // finalize-step button) is already gated on sent + draftDiffers, so a
  // pre-send call is always a bug — refuse it instead of stamping an expiry
  // and superseding early.
  if (!existing.firstSentAt) {
    throw new Error("Only sent offers can be updated. Send the proposal first.");
  }
  // 2026-12-05 incident guard: never publish a blanked builder state over a
  // populated offer (builderEraseGuard).
  assertBuilderSaveKeepsOffer(existing.snapshotJson, state);

  const previous =
    existing.snapshotJson && typeof existing.snapshotJson === "object"
      ? (existing.snapshotJson as Record<string, unknown>)
      : {};
  const catalogAssessment = await materializeProposalCatalog(
    brand.id,
    state.assessment ?? previous.assessment,
    { freezeApplicability: true },
  );
  const assessment = await materializeAgreementTemplate(brand.id, catalogAssessment);
  const baseSnapshot = asJsonObject({
    ...previous,
    kind: existing.kind,
    contactInfo: state.contactInfo ?? previous.contactInfo,
    assessment,
    pricing: state.pricing ?? previous.pricing,
    isTestProposal: state.isTestProposal ?? previous.isTestProposal,
  });
  // Token-once like the send paths: the token comes from the re-read row
  // inside each transaction, so a concurrent publish/send reuses the
  // winner's stored token instead of minting a second one.
  const { quoteRevisions, quoteEngagement } = await getSchemaCapabilities();
  const publishedAt = new Date();
  const primaryContactId = quoteContactSummaryFromSnapshot(baseSnapshot).contactId;
  const discounts = await prisma.brandDiscount.findMany({
    where: catalogDiscountWhereForQuote({
      brandId: brand.id,
      quoteId: existing.id,
      contactId: primaryContactId,
    }),
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const promoDeadline = expiresAtForQuotePublish({ publishedAt, discounts, snapshot: baseSnapshot });
  const snapshot = snapshotWithPromoStamp(baseSnapshot, promoDeadline);
  const expiresAt = resolveQuoteExpiresAtForWrite({ at: publishedAt, snapshot, promoDeadline });

  if (!quoteRevisions) {
    const publicToken = await prisma.$transaction(async (tx) => {
      await lockQuoteMutation(tx, brand.id, existing.id, "publish");
      const freshTokenRow = await tx.quote.findFirst({
        where: { id: existing.id },
        select: { publicToken: true },
      });
      if (!freshTokenRow) throw new Error("Offer not found.");
      const publicToken = freshTokenRow.publicToken ?? randomBytes(32).toString("base64url");
      const clientId = await ensureExclusiveQuoteClient(tx, {
        brandId: brand.id,
        quoteId: existing.id,
        clientId: existing.clientId,
        snapshot,
        fallbackClient: existing.client,
      });

      await tx.quote.update({
        where: { id: existing.id },
        data: {
          clientId,
          snapshotJson: snapshot,
          publishedSnapshotJson: snapshot,
          publicToken,
          publishedAt,
          expiresAt,
          lastActivityAt: publishedAt,
        },
      });
    if (quoteEngagement) {
      await ensureQuoteEngagement({
        brandId: brand.id,
        quoteId: existing.id,
        snapshot: {
          contactInfo: snapshot.contactInfo,
          assessment: snapshot.assessment,
          isTestProposal: snapshot.isTestProposal,
        },
      }, tx);
    }
    return publicToken;
    });
    await supersedeReplacedQuoteOnWrite(brand.id, snapshot, existing.id);
    revalidatePath("/offers");
    revalidatePath(`/offers/${existing.id}`);
    revalidatePath(`/proposal/${publicToken}`);
    return { publicPath: `/proposal/${publicToken}`, version: 1 };
  }

  const { version, publicToken } = await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, existing.id, "publish");
    const freshTokenRow = await tx.quote.findFirst({
      where: { id: existing.id },
      select: { publicToken: true },
    });
    if (!freshTokenRow) throw new Error("Offer not found.");
    const publicToken = freshTokenRow.publicToken ?? randomBytes(32).toString("base64url");
  const latestRevision = await tx.quoteRevision.findFirst({
    where: { brandId: brand.id, quoteId: existing.id },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const version = (latestRevision?.version ?? 0) + 1;

    const clientId = await ensureExclusiveQuoteClient(tx, {
      brandId: brand.id,
      quoteId: existing.id,
      clientId: existing.clientId,
      snapshot,
      fallbackClient: existing.client,
    });

    await tx.quoteRevision.updateMany({
      where: { brandId: brand.id, quoteId: existing.id, supersededAt: null },
      data: { supersededAt: publishedAt },
    });
    await tx.quoteRevision.create({
      data: {
        brandId: brand.id,
        quoteId: existing.id,
        version,
        snapshotJson: snapshot,
        publishedAt,
      },
    });
    await tx.quote.update({
      where: { id: existing.id },
      data: {
        clientId,
        snapshotJson: snapshot,
        publishedSnapshotJson: snapshot,
        publicToken,
        publishedAt,
        expiresAt,
        lastActivityAt: publishedAt,
      },
    });
  if (quoteEngagement) {
    await ensureQuoteEngagement({
      brandId: brand.id,
      quoteId: existing.id,
      snapshot: {
        contactInfo: snapshot.contactInfo,
        assessment: snapshot.assessment,
        isTestProposal: snapshot.isTestProposal,
      },
    }, tx);
  }
  return { version, publicToken };
  });

  await supersedeReplacedQuoteOnWrite(brand.id, snapshot, existing.id);
  revalidatePath("/offers");
  revalidatePath(`/offers/${existing.id}`);
  revalidatePath(`/proposal/${publicToken}`);
  return { publicPath: `/proposal/${publicToken}`, version };
}

export async function getOfferPublicPathAction(offerId: string) {
  const { brand } = await requireQuoteStaffOrThrow();
  const quote = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id, publishedAt: { not: null } },
    select: { publicToken: true },
  });
  return quote?.publicToken ? `/proposal/${quote.publicToken}` : null;
}

export async function getOfferBuilderContextAction(offerId: string): Promise<{
  offerCode: string;
  contactName: string;
} | null> {
  const { brand } = await requireQuoteStaffOrThrow();
  const quote = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: {
      offerCode: true,
      client: { select: { name: true } },
    },
  });
  return quote
    ? { offerCode: quote.offerCode, contactName: quote.client.name }
    : null;
}

/**
 * The saved builder state of an offer, for hydrating a browser that has no
 * local draft for it (INCIDENT 2026-12-05: the builder used to start from
 * empty defaults and autosave them over the server copy). Returns only the
 * two builder blobs; null when the offer does not exist for this brand.
 * Read-only, same staff/brand access as the save action.
 */
export async function getOfferBuilderSnapshotAction(offerId: string): Promise<{
  contactInfo: Record<string, unknown> | null;
  assessment: Record<string, unknown> | null;
} | null> {
  const { brand } = await requireQuoteStaffOrThrow();
  const quote = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: { snapshotJson: true },
  });
  if (!quote) return null;
  const snapshot =
    quote.snapshotJson && typeof quote.snapshotJson === "object" && !Array.isArray(quote.snapshotJson)
      ? (quote.snapshotJson as Record<string, unknown>)
      : {};
  const objectOrNull = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  return {
    contactInfo: objectOrNull(snapshot.contactInfo),
    assessment: objectOrNull(snapshot.assessment),
  };
}

export async function getOfferKindAction(offerId: string): Promise<string | null> {
  const { brand } = await requireQuoteStaffOrThrow();
  const quote = await prisma.quote.findFirst({
    where: { id: offerId, brandId: brand.id },
    select: { kind: true },
  });
  return quote?.kind ?? null;
}
