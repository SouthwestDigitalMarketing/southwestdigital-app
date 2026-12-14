import { prisma } from "@/lib/prisma";
import { deadlineDateOf, deadlineTimeOf } from "@/lib/discounts/deadlineTime";
import { requireStaffBrand } from "@/lib/brands/staff";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { DiscountsCatalog } from "./DiscountsCatalog";

export default async function DiscountsPage() {
  const { brand, dataContext } = await requireStaffBrand();
  const [discounts, contacts, offers] = await Promise.all([
    prisma.brandDiscount.findMany({
      where: { brandId: brand.id },
      orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
      include: {
        offerAssignments: { select: { quote: { select: { id: true } } } },
      },
    }),
    withBrandDataTransaction(dataContext, (transaction) =>
      transaction.contact.findMany({
        where: { brandId: brand.id, isActive: true },
        orderBy: [{ name: "asc" }],
        select: { id: true, name: true, company: true },
      }),
    ),
    prisma.quote.findMany({
      where: { brandId: brand.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, offerCode: true, client: { select: { name: true } } },
    }),
  ]);

  // A discount's contact is read separately, inside the brand context, because
  // Contact is behind row-level security and cannot be a nested read.
  const pickerIds = new Set(contacts.map((contact) => contact.id));
  const missingIds = [
    ...new Set(
      discounts
        .map((discount) => discount.contactId)
        .filter((id): id is string => Boolean(id) && !pickerIds.has(id as string)),
    ),
  ];
  const archivedContacts = missingIds.length
    ? await withBrandDataTransaction(dataContext, (transaction) =>
        transaction.contact.findMany({
          where: { brandId: brand.id, id: { in: missingIds } },
          select: { id: true, name: true },
        }),
      )
    : [];
  const contactNames = new Map(
    [...contacts, ...archivedContacts].map((contact) => [contact.id, contact.name] as const),
  );

  return (
    <div className="p-8">
      <h1 className="sr-only">Discounts</h1>
      <section>
        <h2 className="text-lg font-semibold text-slate-900">Discounts</h2>
        <p className="mt-1 text-base text-slate-500">
          Create a discount, then choose whether the lead sees it the first time they open the proposal. Leave that off to hold it and turn it on later.
        </p>
        <div className="mt-4">
          <DiscountsCatalog
            contacts={contacts}
            discounts={discounts.map((discount) => ({
              id: discount.id,
              name: discount.name,
              kind: discount.kind,
              percent: discount.percent,
              amount: Number(discount.amount),
              title: discount.title,
              details: discount.details,
              activationMode: discount.activationMode,
              activationDelayDays: discount.activationDelayDays,
              deadlineMode: discount.deadlineMode,
              durationDays: discount.durationDays,
              deadlineDate: discount.deadlineDate ? deadlineDateOf(discount.deadlineDate) : null,
              deadlineTime: deadlineTimeOf(discount.deadlineDate),
              active: discount.active,
              contactId: discount.contactId,
              contactName: (discount.contactId && contactNames.get(discount.contactId)) || null,
              offerIds: discount.offerAssignments.map((assignment) => assignment.quote.id),
            }))}
            offers={offers.map((offer) => ({ id: offer.id, offerCode: offer.offerCode, clientName: offer.client.name }))}
          />
        </div>
      </section>
    </div>
  );
}
