import type { Prisma } from "@prisma/client";

/**
 * What a send must do to the client-facing copy when the quote has no live
 * link (never published, or its link was revoked/archived).
 *
 * - Never published: publish the send snapshot (token, published copy,
 *   revision 1).
 * - Revoked before the first send: the draft kept changing while unlinked, so
 *   the first send publishes the send snapshot and refreshes the latest
 *   revision in place (live-before-send rule: no new revision).
 * - Revoked after it was sent: only a new token. The client keeps seeing the
 *   last published version; new content still goes through "Update client's
 *   proposal".
 */
export function sendPublishPlan(fresh: {
  publicToken: string | null;
  publishedAt: Date | null;
  firstSentAt: Date | null;
}) {
  const needsToken = !fresh.publicToken;
  const neverPublished = !fresh.publishedAt;
  const revokedBeforeFirstSend = needsToken && !neverPublished && !fresh.firstSentAt;
  return {
    /** Write a public token (reuse fresh.publicToken when present). */
    needsLink: needsToken || neverPublished,
    /** Write the send snapshot as the published copy and its revision. */
    publishContent: neverPublished || revokedBeforeFirstSend,
  };
}

/**
 * Make the latest revision match the published send snapshot: update it in
 * place, or create revision 1 when none exists.
 */
export async function upsertSendRevision(
  tx: Prisma.TransactionClient,
  input: { brandId: string; quoteId: string; snapshot: unknown; publishedAt: Date },
) {
  const latest = await tx.quoteRevision.findFirst({
    where: { brandId: input.brandId, quoteId: input.quoteId },
    orderBy: { version: "desc" },
    select: { id: true },
  });
  if (latest) {
    await tx.quoteRevision.update({
      where: { id: latest.id },
      data: { snapshotJson: input.snapshot as Prisma.InputJsonValue, publishedAt: input.publishedAt },
    });
    return;
  }
  await tx.quoteRevision.create({
    data: {
      brandId: input.brandId,
      quoteId: input.quoteId,
      version: 1,
      snapshotJson: input.snapshot as Prisma.InputJsonValue,
      publishedAt: input.publishedAt,
    },
  });
}
