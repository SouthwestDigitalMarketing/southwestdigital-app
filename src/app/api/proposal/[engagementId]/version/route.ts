import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { findPublishedPublicQuote } from "@/lib/engagements/publicProposalAccess";
import { prisma } from "@/lib/prisma";
import { getSchemaCapabilities } from "@/lib/database/schemaCapabilities";

/**
 * Staff-safe version poll for `/proposal/[token]` internal tabs (Spec 11).
 * Same access rule as the public page (token + brand by hostname): returns
 * ONLY `{ publishedAt, version }` — never a snapshot, token, expiry, client,
 * or engagement. Cache-Control no-store; 404 like the public page otherwise.
 * Never tracks a view, never writes.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ engagementId: string }> },
) {
  // Next allows one slug name per path segment, and /api/proposal/[engagementId]
  // already exists, so this segment carries the public token under that name.
  const { engagementId: token } = await params;
  const requestHeaders = await headers();
  const hostname = requestHeaders.get("x-hostname");
  const found = await findPublishedPublicQuote({ hostname, token });
  if (!found) {
    return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  }

  const { quoteRevisions } = await getSchemaCapabilities();
  let version = 1;
  if (quoteRevisions) {
    const latest = await prisma.quoteRevision.findFirst({
      where: { brandId: found.brand.id, quoteId: found.quote.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    if (latest) version = latest.version;
  }
  const quote = await prisma.quote.findFirst({
    where: { brandId: found.brand.id, publicToken: token, publishedAt: { not: null } },
    select: { publishedAt: true },
  });
  if (!quote?.publishedAt) {
    return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  }

  const response = NextResponse.json({
    publishedAt: quote.publishedAt.toISOString(),
    version,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
