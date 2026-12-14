import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildProposalCheckoutSummary,
  applyOnboardingWaiver,
  parseProposalCheckoutSelection,
} from "@/lib/engagements/proposalCheckout";
import { resolveOnboardingWaiverForEngagement } from "@/lib/discounts/resolveOnboardingWaiver";
import { hasPublicProposalAccess, publicProposalNotFound } from "@/lib/engagements/publicProposalAccess";
import { catalogCopyFromRows, storedCleanupPlanInputForSnapshot, storedComplexityCleanupPerMonthForSnapshot, storedDesktopMigrationForSnapshot, toPublicBookkeepingProposal } from "@/lib/quotes/publicProposal";
import { staffDateKey } from "@/lib/quotes/staffDates";
import { asCompanyBundleSnapshot } from "@/lib/quotes/companyBundle";
import { getSchemaCapabilities } from "@/lib/database/schemaCapabilities";
import { lockQuoteMutation, QuoteMutationConflictError } from "@/lib/quotes/mutationLock";
import { isQuoteFrozen } from "@/lib/quotes/isQuoteFrozen";
import { parseQboPlanChoices, qboDiscountedPrice, qboPlan, QBO_PRICES_AS_OF } from "@/lib/quotes/qboPlans";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ engagementId: string }> },
) {
  const { engagementId } = await params;
  if (!await hasPublicProposalAccess(request, engagementId, "select")) return publicProposalNotFound();
  const body: unknown = await request.json().catch(() => null);
  const selection = parseProposalCheckoutSelection(body);
  if (!selection) return NextResponse.json({ error: "Invalid proposal selection" }, { status: 400 });

  const engagement = await prisma.engagement.findUnique({
    where: { id: engagementId },
    select: {
      onboardingData: true,
      updatedAt: true,
      brandId: true,
      status: true,
      onboardingFeeStatus: true,
      signedAt: true,
      agreementManagerStatus: true,
      quotes: {
        take: 1,
        select: {
          publishedSnapshotJson: true,
          revisions: {
            take: 1,
            orderBy: { version: "desc" },
            select: { snapshotJson: true },
          },
        },
      },
    },
  });
  if (!engagement) return NextResponse.json({ error: "Engagement not found" }, { status: 404 });
  if (engagement.agreementManagerStatus === "VOIDED" || engagement.agreementManagerStatus === "VOIDED_BEFORE_SIGNATURE" || engagement.agreementManagerStatus === "CANCELLATION_REQUESTED" || engagement.agreementManagerStatus === "TERMINATED_AFTER_SIGNATURE") {
    return NextResponse.json({ error: "This agreement is no longer available for changes." }, { status: 409 });
  }
  if (isQuoteFrozen(engagement)) {
    return NextResponse.json({ error: "A signed proposal selection cannot be changed." }, { status: 409 });
  }
  if (engagement.onboardingFeeStatus === "PAID") {
    return NextResponse.json({ error: "A paid proposal selection cannot be changed." }, { status: 409 });
  }

  const quote = engagement.quotes[0];
  const publishedSnapshot = quote?.revisions[0]?.snapshotJson ?? quote?.publishedSnapshotJson;
  const { proposalCatalog, catalogProductKind } = await getSchemaCapabilities();
  const catalogRows = proposalCatalog
    ? await prisma.catalogService.findMany({
        where: {
          brandId: engagement.brandId,
          active: true,
          ...(catalogProductKind ? { productKind: "bookkeeping" } : {}),
        },
        select: {
          offerKey: true,
          code: true,
          name: true,
          clientBenefit: true,
          internalDescription: true,
        },
      })
    : [];
  let checkout;
  try {
    const publicProposal = toPublicBookkeepingProposal(
      publishedSnapshot,
      catalogCopyFromRows(catalogRows),
    );
    // The public assessment strips the raw companies and bundle options, so
    // hand them to checkout from the stored snapshot: checkout needs them to
    // price the bundle monthly and the one-time setup charges. The public
    // pricing parsing strips the snapshot's one bundle object (raw account
    // data must never go public), so carry the validated object through here.
    const storedAssessment = isRecord(publishedSnapshot) && isRecord(publishedSnapshot.assessment)
      ? publishedSnapshot.assessment
      : {};
    const storedPricing = isRecord(publishedSnapshot) && isRecord(publishedSnapshot.pricing)
      ? publishedSnapshot.pricing
      : {};
    const snapshotBundle = asCompanyBundleSnapshot(storedPricing.companyBundle);
    // Spec 04: the public assessment strips `cleanupPlan`, so carry the
    // whitelisted plan input back in or no plan-bearing checkout can exist.
    const storedPlanInput = storedCleanupPlanInputForSnapshot(publishedSnapshot);
    // Spec 03: the public pricing strips the priced `maintain.complexity`
    // object, so carry the per-month cleanup rate or the real select flow
    // always stores `complexityCleanupAdd: undefined`. Only the number the
    // checkout reads crosses — never the raw complexity selection.
    const complexityCleanupPerMonth = storedComplexityCleanupPerMonthForSnapshot(publishedSnapshot);
    // Spec 05: the public pricing strips the priced `desktopMigration`
    // object, so carry the validated lines + total back in or the real
    // select flow always stores the one-time total without the migration.
    const storedMigration = storedDesktopMigrationForSnapshot(publishedSnapshot);
    checkout = buildProposalCheckoutSummary(
      {
        assessment: {
          ...publicProposal.assessment,
          companies: storedAssessment.companies,
          bundlePricingOptions: storedAssessment.bundlePricingOptions,
          bundlePricingDefaults: storedAssessment.bundlePricingDefaults,
          ...(storedPlanInput !== null ? { cleanupPlan: storedPlanInput } : {}),
        },
        pricing: {
          ...publicProposal.pricing,
          ...(snapshotBundle ? { companyBundle: snapshotBundle } : {}),
          // The public maintain tier carries the monthly only; restore the
          // whitelisted complexity cleanup rate for the checkout math.
          ...(complexityCleanupPerMonth > 0
            ? { maintain: { ...publicProposal.pricing.maintain, complexity: { cleanupPerMonthTotal: complexityCleanupPerMonth } } }
            : {}),
          // The public pricing strips the priced migration object; restore
          // the whitelisted lines + total for the checkout math.
          ...(storedMigration ? { desktopMigration: storedMigration } : {}),
        },
        // The public view strips staff-only fields; the test flag still decides the $1 test checkout.
        isTestProposal: isRecord(publishedSnapshot) && publishedSnapshot.isTestProposal === true,
      },
      selection,
      // M3: the selection date (firm-Chicago calendar) anchors the plan refresh.
      { todayISO: staffDateKey(new Date()) },
    );
    if (await resolveOnboardingWaiverForEngagement(engagementId)) {
      checkout = applyOnboardingWaiver(checkout);
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Published pricing is invalid." },
      { status: 409 },
    );
  }

  const onboardingData = isRecord(engagement.onboardingData) ? engagement.onboardingData : {};
  const existingState = isRecord(onboardingData.proposalBuilderState) ? onboardingData.proposalBuilderState : {};
  const proposalBuilderState = {
    ...existingState,
    services: {
      ...checkout,
      selectedTier: checkout.tier,
      selectedTierLabel: checkout.tierLabel,
      selectedAt: new Date().toISOString(),
    },
    // QuickBooks plan picked for an add-on that needs a new file (Tom, 2026-12-14), so we can
    // open it right after signing. Only plans for add-ons in this selection are kept.
    qboPlans: Object.entries(parseQboPlanChoices(isRecord(body) ? body.qboPlans : null, selection.selectedAdditionalOptionIds))
      .map(([addOnId, planId]) => {
        const plan = qboPlan(planId);
        return { addOnId, planId, planName: plan.name, listPrice: plan.listPrice, firstYearPrice: qboDiscountedPrice(plan), pricesAsOf: QBO_PRICES_AS_OF };
      }),
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  // WAIVED counts as paid (lifecycle), so it is only set when nothing is due today; a waived fee
  // with a migration or first month still due stays REQUIRED until the payment lands (2026-12-13).
  const onboardingFeeStatus = checkout.onboardingFee === 0 && checkout.amountDueNow === 0 ? "WAIVED" : "REQUIRED";

  const updated = await prisma.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({ where: { engagementId, brandId: engagement.brandId }, select: { id: true } });
    if (!quote) throw new QuoteMutationConflictError("Offer not found.");
    await lockQuoteMutation(tx, engagement.brandId, quote.id, "select");
    return tx.engagement.updateMany({
    where: { id: engagementId, brandId: engagement.brandId, signedAt: null, updatedAt: engagement.updatedAt,
      onboardingData: { equals: onboardingData as Prisma.InputJsonValue } },
    data: {
      onboardingData: { ...onboardingData, proposalBuilderState } as Prisma.InputJsonValue,
      onboardingFee: checkout.onboardingFee,
      onboardingFeeStatus,
      scopingMode: "AGREEMENT",
      isExpedited: true,
      agreementText: null,
      agreementTextHash: null,
    },
    });
  }).catch((error: unknown) => {
    if (error instanceof QuoteMutationConflictError) return { count: 0 };
    throw error;
  });
  if (updated.count !== 1) return NextResponse.json({ error: "The proposal changed in another tab. Reload before selecting again." }, { status: 409 });

  return NextResponse.json({ ok: true, checkout });
}
