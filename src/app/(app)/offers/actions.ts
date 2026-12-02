"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { requireQuoteStaffOrThrow } from "@/lib/quotes/access";
import { contactInfoFromCrm } from "@/lib/quotes/fromContacts";
import { getSchemaCapabilities } from "@/lib/database/schemaCapabilities";
import { ensureQuoteEngagement } from "@/lib/engagements/fromOffer";
import { assertQuoteNotFrozen, quoteFreezeSelect } from "@/lib/quotes/isQuoteFrozen";
import { lockQuoteMutation } from "@/lib/quotes/mutationLock";
import {
  quoteClientDetailsFromSnapshot,
} from "@/lib/quotes/clientInfo";
import { resolveSendExpiry, supersedeReplacedOnFirstSend } from "@/lib/quotes/sendExpiry";
export async function markQuoteSentAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Quote ID required");

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
    select: { id: true, ...quoteFreezeSelect, firstSentAt: true, expiresAt: true, snapshotJson: true, publishedAt: true, publicToken: true },
  });
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);
  if (quote.status !== "draft" && quote.status !== "completed") {
    throw new Error("Only unsent offers can be marked sent");
  }

  const now = new Date();
  const send = await resolveSendExpiry({
    brandId: brand.id,
    quoteId: quote.id,
    quote,
    snapshot: quote.snapshotJson,
    publishedAt: quote.publishedAt ?? null,
    at: now,
  });
  // A send of a never-published quote must still work: publish first (token
  // once, stamp the send snapshot as the published copy, revision 1 once).
  const { quoteRevisions } = await getSchemaCapabilities();
  // Two near-simultaneous sends each minted a token pre-tx and the last
  // writer orphaned the loser's link. The token comes from the re-read row
  // instead: the winner's stored token is reused, and only a still tokenless
  // row mints once.
  const { firstSentAtBefore } = await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, "edit");
    const fresh = await tx.quote.findFirst({
      where: { id: quote.id },
      select: { publicToken: true, firstSentAt: true, publishedAt: true },
    });
    if (!fresh) throw new Error("Not found");
    const publicToken = fresh.publicToken ?? randomBytes(32).toString("base64url");
    const needsPublish = !fresh.publicToken || !fresh.publishedAt;
    const publishedAt = fresh.publishedAt ?? now;
    await tx.quote.update({
    where: { id: quote.id },
    data: {
      status: "sent",
      sentAt: now,
      firstSentAt: fresh.firstSentAt ?? now,
      lastSentAt: now,
      lastActivityAt: now,
      expiresAt: send.expiresAt,
      snapshotJson: send.snapshot as Prisma.InputJsonValue,
      ...(needsPublish
        ? {
            publicToken,
            publishedAt,
            publishedSnapshotJson: send.snapshot as Prisma.InputJsonValue,
          }
        : {}),
    },
    });
    if (needsPublish && quoteRevisions) {
      const latestRevision = await tx.quoteRevision.findFirst({
        where: { brandId: brand.id, quoteId: quote.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      if (!latestRevision) {
        await tx.quoteRevision.create({
          data: {
            brandId: brand.id,
            quoteId: quote.id,
            version: 1,
            snapshotJson: send.snapshot as Prisma.InputJsonValue,
            publishedAt,
          },
        });
      }
    }
    return { publicToken, firstSentAtBefore: fresh.firstSentAt };
  });

  await supersedeReplacedOnFirstSend({
    brandId: brand.id,
    quoteId: quote.id,
    snapshot: send.snapshot,
    firstSentAtBefore,
  });
  revalidatePath("/offers");
  redirect(`/offers/${id}?sent=1`);
}

export async function resendQuoteAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Quote ID required");

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
    select: { id: true, ...quoteFreezeSelect, firstSentAt: true, expiresAt: true, snapshotJson: true, publishedAt: true, publicToken: true },
  });
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);
  if (quote.status === "draft" || quote.status === "archived") {
    throw new Error("Only sent offers can be resent");
  }

  const now = new Date();
  const send = await resolveSendExpiry({
    brandId: brand.id,
    quoteId: quote.id,
    quote,
    snapshot: quote.snapshotJson,
    publishedAt: quote.publishedAt ?? null,
    at: now,
  });
  // Backstop like markQuoteSentAction: a resent quote with no public token
  // still needs a readable client link.
  const { quoteRevisions } = await getSchemaCapabilities();
  // Same token-once rule as markQuoteSentAction: the token comes from the
  // re-read row so a concurrent send's token wins.
  const { firstSentAtBefore } = await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, "edit");
    const fresh = await tx.quote.findFirst({
      where: { id: quote.id },
      select: { publicToken: true, firstSentAt: true, publishedAt: true },
    });
    if (!fresh) throw new Error("Not found");
    const publicToken = fresh.publicToken ?? randomBytes(32).toString("base64url");
    const needsPublish = !fresh.publicToken || !fresh.publishedAt;
    const publishedAt = fresh.publishedAt ?? now;
    await tx.quote.update({
    where: { id: quote.id },
    data: {
      status: "sent",
      sentAt: now,
      firstSentAt: fresh.firstSentAt ?? now,
      lastSentAt: now,
      lastActivityAt: now,
      lastFollowUpAt: now,
      expiresAt: send.expiresAt,
      snapshotJson: send.snapshot as Prisma.InputJsonValue,
      ...(needsPublish
        ? {
            publicToken,
            publishedAt,
            publishedSnapshotJson: send.snapshot as Prisma.InputJsonValue,
          }
        : {}),
    },
    });
    if (needsPublish && quoteRevisions) {
      const latestRevision = await tx.quoteRevision.findFirst({
        where: { brandId: brand.id, quoteId: quote.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      if (!latestRevision) {
        await tx.quoteRevision.create({
          data: {
            brandId: brand.id,
            quoteId: quote.id,
            version: 1,
            snapshotJson: send.snapshot as Prisma.InputJsonValue,
            publishedAt,
          },
        });
      }
    }
    return { firstSentAtBefore: fresh.firstSentAt };
  });

  await supersedeReplacedOnFirstSend({
    brandId: brand.id,
    quoteId: quote.id,
    snapshot: send.snapshot,
    firstSentAtBefore,
  });
  revalidatePath("/offers");
  revalidatePath(`/offers/${id}`);
}

function offerSlug(name: string) {
  const clientPart =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || "offer";
  const datePart = new Date().toISOString().slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${clientPart}-${datePart}-${rand}`;
}

export async function reassignQuoteContactAction(formData: FormData) {
  const { brand, dataContext } = await requireQuoteStaffOrThrow();
  const quoteId = (formData.get("id") as string | null)?.trim() ?? "";
  const contactId = (formData.get("contactId") as string | null)?.trim() ?? "";
  if (!quoteId) throw new Error("Quote ID required");
  if (!contactId) throw new Error("Contact ID required");

  const [quote, contact] = await Promise.all([
    prisma.quote.findFirst({
      where: { id: quoteId, brandId: brand.id },
      select: {
        id: true,
        clientId: true,
        engagementId: true,
        ...quoteFreezeSelect,
        firstSentAt: true,
        publishedAt: true,
        publicToken: true,
        snapshotJson: true,
        client: { select: { name: true, email: true, company: true } },
      },
    }),
    withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findFirst({
      where: { id: contactId, brandId: brand.id },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        email: true,
        phoneE164: true,
        phoneNumber: true,
        company: true,
        roleTitle: true,
      },
    })),
  ]);

  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);
  if (!contact) throw new Error("Contact not found");
  if (!quote.snapshotJson || typeof quote.snapshotJson !== "object" || Array.isArray(quote.snapshotJson)) {
    throw new Error("Offer snapshot is malformed.");
  }

  const snapshot = {
    ...quote.snapshotJson,
    contactInfo: contactInfoFromCrm([
      {
        ...contact,
        phoneNumber: contact.phoneNumber ?? undefined,
      },
    ]),
  };
  const client = quoteClientDetailsFromSnapshot(snapshot, quote.client);
  const { quoteRevisions, quoteEngagement } = await getSchemaCapabilities();
  // Spec 11 routing: a sent quote takes the draft-only path (snapshotJson,
  // never the published copy, no revision); an unsent quote takes the
  // pre-send live path (latest revision updated in place, no expiry or promo
  // stamp, no supersede). Frozen quotes already threw above.
  //
  // The branch decision is re-read INSIDE the transaction after the row lock:
  // a send that lands between our first read and the lock takes the sent
  // (draft-only) branch, and a freeze that lands meanwhile throws with no
  // quote write. The token also comes from the fresh row, so a concurrent
  // send's token wins instead of being orphaned by a second mint.
  const sentBeforeTx = quote.firstSentAt !== null;

  const { nowSent, liveToken } = await prisma.$transaction(async (tx) => {
  await lockQuoteMutation(tx, brand.id, quote.id, sentBeforeTx ? "edit" : "publish");
  const fresh = await tx.quote.findFirst({
    where: { id: quote.id },
    select: {
      ...quoteFreezeSelect,
      status: true,
      firstSentAt: true,
      publicToken: true,
      publishedAt: true,
    },
  });
  if (!fresh) throw new Error("Not found");
  assertQuoteNotFrozen(fresh);
  const nowSent = fresh.firstSentAt !== null;
  const liveToken = fresh.publicToken ?? randomBytes(32).toString("base64url");
  const liveAt = fresh.publishedAt ?? new Date();
  const clientRecord = await tx.quoteClient.create({
    data: {
      brandId: brand.id,
      name: client.name,
      email: client.email,
      company: client.company,
    },
    select: { id: true },
  });

  if (nowSent) {
    await tx.quote.update({
      where: { id: quote.id },
      data: {
        clientId: clientRecord.id,
        snapshotJson: snapshot,
      },
    });
  } else if (!quoteRevisions) {
    await tx.quote.update({
      where: { id: quote.id },
      data: {
        clientId: clientRecord.id,
        snapshotJson: snapshot,
        publishedSnapshotJson: snapshot,
        publicToken: liveToken,
        publishedAt: liveAt,
        lastActivityAt: liveAt,
      },
    });
  } else {
    const latestRevision = await tx.quoteRevision.findFirst({
      where: { brandId: brand.id, quoteId: quote.id },
      orderBy: { version: "desc" },
      select: { id: true, version: true },
    });
    if (latestRevision) {
      // Pre-send saves never mint revisions: update the draft revision in
      // place, stamping when it went live.
      await tx.quoteRevision.update({
        where: { id: latestRevision.id },
        data: { snapshotJson: snapshot, publishedAt: liveAt },
      });
    } else {
      await tx.quoteRevision.create({
        data: {
          brandId: brand.id,
          quoteId: quote.id,
          version: 1,
          snapshotJson: snapshot,
          publishedAt: liveAt,
        },
      });
    }
    await tx.quote.update({
      where: { id: quote.id },
      data: {
        clientId: clientRecord.id,
        snapshotJson: snapshot,
        publishedSnapshotJson: snapshot,
        publicToken: liveToken,
        publishedAt: liveAt,
        lastActivityAt: liveAt,
      },
    });
  }

  if (quoteEngagement && (quote.engagementId || quote.publishedAt)) {
    await ensureQuoteEngagement({
      brandId: brand.id,
      quoteId: quote.id,
        snapshot: {
          contactInfo: snapshot.contactInfo,
          assessment: (snapshot as Record<string, unknown>).assessment,
          isTestProposal: (snapshot as Record<string, unknown>).isTestProposal,
        },
    }, tx);
  }
  return { nowSent, liveToken };
  });

  revalidatePath("/offers");
  revalidatePath(`/offers/${quote.id}`);
  if (!nowSent) {
    revalidatePath(`/proposal/${liveToken}`);
  }
}

export async function duplicateQuoteAction(formData: FormData) {
  const { brand, dataContext } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  const contactId = (formData.get("contactId") as string | null)?.trim() ?? "";
  const archived = formData.get("archived") === "1";
  const testProposal = formData.get("testProposal") === "1";
  if (!id) throw new Error("Quote ID required");

  const replace = formData.get("replace") === "1";
  const [quote, contact] = await Promise.all([
    prisma.quote.findFirst({
      where: { id, brandId: brand.id },
      include: {
        client: { select: { name: true, email: true, company: true } },
        lineItems: { orderBy: { sortOrder: "asc" } },
        engagement: {
          select: { status: true, signedAt: true, onboardingFeeStatus: true, onboardingData: true },
        },
      },
    }),
    contactId
      ? withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findFirst({
          where: { id: contactId, brandId: brand.id },
          select: {
            id: true,
            name: true,
            firstName: true,
            lastName: true,
            email: true,
            phoneE164: true,
            phoneNumber: true,
            company: true,
            roleTitle: true,
          },
        }))
      : Promise.resolve(null),
  ]);
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);
  if (contactId && !contact) throw new Error("Contact not found");
  if (!quote.snapshotJson || typeof quote.snapshotJson !== "object" || Array.isArray(quote.snapshotJson)) {
    throw new Error("Offer snapshot is malformed.");
  }

  const sourceSnapshot = quote.snapshotJson as Record<string, unknown>;
  const sourceAssessment = sourceSnapshot.assessment;
  const freshAssessment: Record<string, unknown> | null = sourceAssessment && typeof sourceAssessment === "object" && !Array.isArray(sourceAssessment)
    ? { ...(sourceAssessment as Record<string, unknown>), waiveOnboardingFee: false }
    : null;
  if (freshAssessment) {
    // A duplicate is a fresh lead-facing proposal: a first-payment credit
    // must never apply twice, so the credit and its client-readable reason
    // are cleared here (both plain and replace duplicates set
    // isFreshDuplicate below). A stored explicit start month would go stale,
    // so it is cleared too — staff re-sets it. Other terms carry.
    delete freshAssessment.firstPaymentCredit;
    delete freshAssessment.firstPaymentCreditReason;
    delete freshAssessment.serviceStartMonth;
  }
  const snapshot = {
    ...sourceSnapshot,
    // Duplicates are fresh lead-facing proposals and must not inherit
    // contact-specific promotions from the source offer.
    isFreshDuplicate: true,
    duplicatedFromOfferCode: quote.offerCode,
    suppressPromotions: true,
    isTestProposal: testProposal,
    ...(replace ? { replacesQuoteId: quote.id } : {}),
    ...(freshAssessment ? { assessment: freshAssessment } : {}),
    ...(contact
      ? {
          contactInfo: contactInfoFromCrm([
            { ...contact, phoneNumber: contact.phoneNumber ?? undefined },
          ]),
        }
      : {}),
  } as Prisma.InputJsonValue;

  const client = quoteClientDetailsFromSnapshot(snapshot, quote.client);
  const clientRecord = await prisma.quoteClient.create({
    data: {
      brandId: brand.id,
      name: client.name,
      email: client.email,
      company: client.company,
    },
    select: { id: true },
  });

  const duplicate = await prisma.quote.create({
    data: {
      brandId: brand.id,
      slug: offerSlug(client.name),
      clientId: clientRecord.id,
      kind: quote.kind,
      status: archived ? "archived" : "draft",
      packageId: quote.packageId,
      totalOneTime: quote.totalOneTime,
      totalRecurring: quote.totalRecurring,
      onboardingFee: quote.onboardingFee,
      snapshotJson: snapshot,
      // A duplicate is a new lead-facing proposal. Never carry over the
      // original proposal link, publication/view state, engagement, or send
      // timestamps, even if a database default or a future schema change adds
      // one of those fields.
      publishedSnapshotJson: Prisma.DbNull,
      publicToken: null,
      publishedAt: null,
      firstViewedAt: null,
      engagementId: null,
      sentAt: null,
      firstSentAt: null,
      lastSentAt: null,
      expiresAt: null,
      lineItems: {
        create: quote.lineItems.map((item, index) => ({
          label: item.label,
          description: item.description,
          amount: item.amount,
          billingType: item.billingType,
          sortOrder: index * 10,
        })),
      },
    },
    select: { id: true, kind: true },
  });

  revalidatePath("/offers");
  redirect(`/offers?highlight=${duplicate.id}${archived ? "&archived=1" : ""}`);
}

export async function clearDuplicateMarkerAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Offer ID required");

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
      select: { id: true, ...quoteFreezeSelect, snapshotJson: true },
  });
  if (!quote) throw new Error("Not found");
    assertQuoteNotFrozen(quote);
  if (!quote.snapshotJson || typeof quote.snapshotJson !== "object" || Array.isArray(quote.snapshotJson)) {
    throw new Error("Offer snapshot is malformed.");
  }

  const snapshot = Object.fromEntries(
    Object.entries(quote.snapshotJson as Record<string, unknown>)
      .filter(([key]) => key !== "isFreshDuplicate"),
  );
  await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, "edit");
    await tx.quote.update({
    where: { id: quote.id },
    data: { snapshotJson: snapshot as Prisma.InputJsonValue },
    });
  });

  revalidatePath("/offers");
}

export async function deleteQuoteAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Offer ID required");

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
    select: { id: true, ...quoteFreezeSelect },
  });
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);
  await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, "delete");
    await tx.quote.delete({ where: { id: quote.id } });
  });
  revalidatePath("/offers");
}

export async function setOfferStatusAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  const status = (formData.get("status") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Offer ID required");
  if (
    status !== "draft" &&
    status !== "completed" &&
    status !== "archived" &&
    status !== "sent" &&
    status !== "accepted" &&
    status !== "rejected"
  ) {
    throw new Error("Invalid offer status.");
  }

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
    select: {
      id: true,
      sentAt: true,
      firstSentAt: true,
      publicToken: true,
      expiresAt: true,
      snapshotJson: true,
      publishedAt: true,
      ...quoteFreezeSelect,
    },
  });
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);

  const revokePublicLink = status === "archived" && !quote.engagement?.signedAt;
  const sentAt = status === "sent" ? new Date() : null;
  const send = sentAt
    ? await resolveSendExpiry({
        brandId: brand.id,
        quoteId: quote.id,
        quote,
        snapshot: quote.snapshotJson,
        publishedAt: quote.publishedAt ?? null,
        at: sentAt,
      })
    : null;
  // A send of a never-published quote must publish first (token once, the
  // stamped send snapshot as the published copy, revision 1 once) — the same
  // block markQuoteSentAction uses — so the next builder save hits the normal
  // sent path instead of the never-published backstop.
  //
  // The token comes from the re-read row inside the transaction: two
  // near-simultaneous sends reuse the winner's stored token instead of each
  // minting one and orphaning the loser's link.
  const { quoteRevisions } = sentAt
    ? await getSchemaCapabilities()
    : { quoteRevisions: false };
  const { publicToken, firstSentAtBefore, didPublish } = await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, status === "archived" ? "edit" : "restore");
    const fresh = sentAt
      ? await tx.quote.findFirst({
          where: { id: quote.id },
          select: { publicToken: true, firstSentAt: true, sentAt: true, publishedAt: true },
        })
      : null;
    if (sentAt && !fresh) throw new Error("Not found");
    const token = fresh?.publicToken ?? quote.publicToken ?? randomBytes(32).toString("base64url");
    const needsPublish = Boolean(sentAt) && (!fresh?.publicToken || !fresh?.publishedAt);
    const publishedAt = fresh?.publishedAt ?? sentAt ?? new Date();
    await tx.quote.update({
    where: { id: quote.id },
    data: {
      status,
      ...(revokePublicLink ? { publicToken: null } : {}),
      ...(sentAt && send
        ? {
            sentAt,
            firstSentAt: fresh?.firstSentAt ?? fresh?.sentAt ?? sentAt,
            lastSentAt: sentAt,
            expiresAt: send.expiresAt,
            snapshotJson: send.snapshot as Prisma.InputJsonValue,
            ...(needsPublish
              ? {
                  publicToken: token,
                  publishedAt,
                  publishedSnapshotJson: send.snapshot as Prisma.InputJsonValue,
                }
              : {}),
          }
        : {}),
    },
    });
    if (needsPublish && sentAt && quoteRevisions) {
      const latestRevision = await tx.quoteRevision.findFirst({
        where: { brandId: brand.id, quoteId: quote.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      if (!latestRevision) {
        await tx.quoteRevision.create({
          data: {
            brandId: brand.id,
            quoteId: quote.id,
            version: 1,
            snapshotJson: send?.snapshot as Prisma.InputJsonValue,
            publishedAt,
          },
        });
      }
    }
    return { publicToken: token, firstSentAtBefore: fresh?.firstSentAt ?? null, didPublish: needsPublish };
  });

  if (sentAt) {
    await supersedeReplacedOnFirstSend({
      brandId: brand.id,
      quoteId: quote.id,
      snapshot: send?.snapshot ?? quote.snapshotJson,
      firstSentAtBefore,
    });
  }
  revalidatePath("/offers");
  revalidatePath(`/offers/${id}`);
  if (didPublish) {
    revalidatePath(`/proposal/${publicToken}`);
  } else if (revokePublicLink && quote.publicToken) {
    revalidatePath(`/proposal/${quote.publicToken}`);
  }
}

export async function revokeOfferPublicLinkAction(formData: FormData) {
  const { brand } = await requireQuoteStaffOrThrow();
  const id = (formData.get("id") as string | null)?.trim() ?? "";
  if (!id) throw new Error("Offer ID required");

  const quote = await prisma.quote.findFirst({
    where: { id, brandId: brand.id },
    select: { id: true, ...quoteFreezeSelect, publicToken: true },
  });
  if (!quote) throw new Error("Not found");
  assertQuoteNotFrozen(quote);

  await prisma.$transaction(async (tx) => {
    await lockQuoteMutation(tx, brand.id, quote.id, "edit");
    await tx.quote.update({
    where: { id: quote.id },
    data: { publicToken: null },
    });
  });

  revalidatePath("/offers");
  revalidatePath(`/offers/${id}`);
  if (quote.publicToken) {
    revalidatePath(`/proposal/${quote.publicToken}`);
  }
}
