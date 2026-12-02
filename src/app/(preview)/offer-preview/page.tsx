import { redirect } from "next/navigation";
import { requireQuoteStaff } from "@/lib/quotes/access";
import { prisma } from "@/lib/prisma";
import { resolveBrandProposalOrigin } from "@/lib/quotes/acceptedCopy";
import { offerPreviewRedirectTarget } from "@/app/(app)/offers/builder/offerLiveView";

type PageProps = {
  searchParams: Promise<{ offer?: string }>;
};

/**
 * Spec 11: the `/offer-preview` tab is gone.
 *
 * Staff-only redirect: `?offer=<id>` for a saved offer goes to its staff
 * link (which never counts as a view); anything else goes to the offers
 * list. No preview UI renders here anymore.
 */
export default async function OfferPreviewPage({ searchParams }: PageProps) {
  const { brand } = await requireQuoteStaff();
  const { offer } = await searchParams;
  if (!offer) redirect("/offers");
  const quote = await prisma.quote.findFirst({
    where: { id: offer, brandId: brand.id },
    select: { publicToken: true },
  });
  if (!quote?.publicToken) redirect("/offers");
  // redirect() throws NEXT_REDIRECT, so it must stay outside the try/catch.
  let origin: string | null = null;
  try {
    ({ origin } = await resolveBrandProposalOrigin(brand.id));
  } catch {
    origin = null;
  }
  if (!origin) redirect("/offers");
  redirect(`${origin}${offerPreviewRedirectTarget(quote.publicToken)}`);
}
