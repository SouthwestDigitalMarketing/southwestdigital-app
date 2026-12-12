import "server-only";

import type { Prisma } from "@prisma/client";
import { ISUZU_KEY, ISUZU_SEED, ISUZU_VEHICLE, type VehicleKind } from "./isuzu";

type Tx = Prisma.TransactionClient;

export const ITEM_SELECT = {
  id: true, kind: true, slug: true, title: true, status: true, summary: true, notes: true, position: true,
  intervalMonths: true, intervalMiles: true, lastDoneAt: true, lastDoneMiles: true, updatedAt: true,
} satisfies Prisma.VehicleItemSelect;
export type ItemView = Prisma.VehicleItemGetPayload<{ select: typeof ITEM_SELECT }>;

/** The Rodeo and its starting rows; adds whatever is missing, never overwrites what Tom changed. */
export async function ensureIsuzu(tx: Tx, brandId: string) {
  const vehicle = await tx.vehicle.upsert({
    where: { brandId_key: { brandId, key: ISUZU_KEY } },
    update: {},
    create: {
      brandId, key: ISUZU_KEY, name: ISUZU_VEHICLE.name, description: ISUZU_VEHICLE.description,
      mileage: ISUZU_VEHICLE.mileage, mileageAt: new Date(`${ISUZU_VEHICLE.mileageAt}T12:00:00Z`),
    },
  });
  const have = await tx.vehicleItem.findMany({ where: { vehicleId: vehicle.id }, select: { kind: true, slug: true } });
  const known = new Set(have.map((i) => `${i.kind}/${i.slug}`));
  const missing = ISUZU_SEED.map((seed, position) => ({ seed, position })).filter(({ seed }) => !known.has(`${seed.kind}/${seed.slug}`));
  if (missing.length) {
    await tx.vehicleItem.createMany({
      data: missing.map(({ seed, position }) => ({
        brandId, vehicleId: vehicle.id, kind: seed.kind, slug: seed.slug, title: seed.title, status: seed.status ?? "",
        summary: seed.summary ?? "", notes: seed.notes ?? "", position,
        intervalMonths: seed.intervalMonths ?? null, intervalMiles: seed.intervalMiles ?? null,
      })),
      skipDuplicates: true,
    });
  }
  return vehicle;
}

export async function loadItems(tx: Tx, brandId: string, kind: VehicleKind) {
  const vehicle = await ensureIsuzu(tx, brandId);
  const items = await tx.vehicleItem.findMany({ where: { vehicleId: vehicle.id, kind }, orderBy: { position: "asc" }, select: ITEM_SELECT });
  return { vehicle, items };
}

export async function loadItem(tx: Tx, brandId: string, kind: VehicleKind, slug: string) {
  const vehicle = await ensureIsuzu(tx, brandId);
  const item = await tx.vehicleItem.findUnique({ where: { vehicleId_kind_slug: { vehicleId: vehicle.id, kind, slug } }, select: ITEM_SELECT });
  return { vehicle, item };
}
