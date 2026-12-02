import { Suspense } from "react";
import { requireQuoteStaff } from "@/lib/quotes/access";
import { prisma } from "@/lib/prisma";
import { getSchemaCapabilities } from "@/lib/database/schemaCapabilities";
import { ensureDefaultAgreementTemplate } from "@/lib/agreements/repository";
import {
  DEFAULT_AGREEMENT_TEMPLATE_NAME,
  DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
} from "@/lib/agreements/template";
import type { AgreementTemplateOption } from "@/lib/agreements/types";
import ProposalIntroDemo from "../builder/ProposalIntroDemo";

export default async function OfferIntroPage() {
  const { brand } = await requireQuoteStaff();
  const { agreementTemplates: hasAgreementTemplates } = await getSchemaCapabilities();

  const agreementTemplatesPromise: Promise<AgreementTemplateOption[]> = hasAgreementTemplates
    ? ensureDefaultAgreementTemplate(brand.id).then(() => prisma.agreementTemplate.findMany({
        where: { brandId: brand.id, status: "active" },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
        select: { id: true, name: true, description: true, content: true, isDefault: true },
      }))
    : Promise.resolve([{
        id: "built-in-bookkeeping-services",
        name: DEFAULT_AGREEMENT_TEMPLATE_NAME,
        description: "Built-in bookkeeping services agreement",
        content: DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
        isDefault: true,
      }]);

  const [mediaItems, mediaFolders, agreementTemplates] = await Promise.all([
    prisma.brandMedia.findMany({
      where: { brandId: brand.id },
      select: { id: true, name: true, type: true, url: true, folderId: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.brandMediaFolder.findMany({
      where: { brandId: brand.id },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
    agreementTemplatesPromise,
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading…</div>}>
      <ProposalIntroDemo
        mediaItems={mediaItems}
        mediaFolders={mediaFolders}
        agreementTemplates={agreementTemplates}
      />
    </Suspense>
  );
}
