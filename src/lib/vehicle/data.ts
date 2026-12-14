import "server-only";

import type { Prisma } from "@prisma/client";
import { ISUZU_KEY, ISUZU_SEED, ISUZU_VEHICLE, type VehicleKind } from "./isuzu";
import { planFor, type PlanSeed } from "./plan";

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

export const TASK_SELECT = {
  id: true, stage: true, slug: true, group: true, title: true, body: true, answer: true, done: true, position: true, updatedAt: true,
} satisfies Prisma.VehicleTaskSelect;
export type TaskView = Prisma.VehicleTaskGetPayload<{ select: typeof TASK_SELECT }>;

/** A repair's plan lines; adds whatever the seed has that the database doesn't, never overwrites Tom's answers or ticks. */
export async function ensurePlan(tx: Tx, brandId: string, itemId: string, plan: PlanSeed) {
  const have = await tx.vehicleTask.findMany({ where: { itemId }, select: { slug: true } });
  const known = new Set(have.map((t) => t.slug));
  const missing = plan.tasks.map((seed, position) => ({ seed, position })).filter(({ seed }) => !known.has(seed.slug));
  if (missing.length) {
    await tx.vehicleTask.createMany({
      data: missing.map(({ seed, position }) => ({
        brandId, itemId, stage: seed.stage, slug: seed.slug, group: seed.group ?? "", title: seed.title,
        body: seed.body ?? "", answer: seed.answer ?? "", position,
      })),
      skipDuplicates: true,
    });
  }
}

export async function loadPlan(tx: Tx, brandId: string, slug: string) {
  const plan = planFor(slug);
  const { vehicle, item } = await loadItem(tx, brandId, "repair", slug);
  if (!plan || !item) return { vehicle, item, plan: null, tasks: [] as TaskView[] };
  await ensurePlan(tx, brandId, item.id, plan);
  const tasks = await tx.vehicleTask.findMany({ where: { itemId: item.id }, orderBy: { position: "asc" }, select: TASK_SELECT });
  return { vehicle, item, plan, tasks };
}
