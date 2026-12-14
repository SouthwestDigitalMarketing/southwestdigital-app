"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { ensureIsuzu } from "@/lib/vehicle/data";
import { statusesFor, type VehicleKind } from "@/lib/vehicle/isuzu";
import { withBrandDataTransaction } from "@/lib/tenancy/context";

export type SaveState = { error?: string; saved?: boolean };

const KINDS = ["maintenance", "repair", "upgrade"] as const;
const miles = z.preprocess((v) => (v === "" || v == null ? null : Number(String(v).replace(/[,\s]/g, ""))), z.number().int().min(0).max(2_000_000).nullable());
const count = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(240).nullable());
const day = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a full date.").nullable());

const itemSchema = z.object({
  kind: z.enum(KINDS),
  slug: z.string().min(1).max(60),
  status: z.string().max(40).default(""),
  summary: z.string().max(2000).default(""),
  notes: z.string().max(20000).default(""),
  intervalMonths: count,
  intervalMiles: miles,
  lastDoneAt: day,
  lastDoneMiles: miles,
});

function noon(d: string | null) {
  return d ? new Date(`${d}T12:00:00Z`) : null;
}

function message(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the details.";
  if (error instanceof Error) return error.message;
  return "That did not save. Try again.";
}

/** Saves one row's details page. Maintenance saves the interval and last time done; repairs and upgrades save status. */
export async function saveItem(_prev: SaveState, form: FormData): Promise<SaveState> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const input = itemSchema.parse(Object.fromEntries(form));
    const kind = input.kind as VehicleKind;
    if (kind !== "maintenance" && !statusesFor(kind).includes(input.status)) throw new Error("Pick a status.");
    await withBrandDataTransaction(dataContext, async (tx) => {
      const vehicle = await ensureIsuzu(tx, dataContext.brandId);
      await tx.vehicleItem.update({
        where: { vehicleId_kind_slug: { vehicleId: vehicle.id, kind, slug: input.slug } },
        data: kind === "maintenance"
          ? { notes: input.notes, intervalMonths: input.intervalMonths, intervalMiles: input.intervalMiles, lastDoneAt: noon(input.lastDoneAt), lastDoneMiles: input.lastDoneMiles }
          : { status: input.status, summary: input.summary, notes: input.notes },
      });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/isuzu", "layout");
  return { saved: true };
}

/** Odometer reading, as of today. */
export async function saveMileage(_prev: SaveState, form: FormData): Promise<SaveState> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const mileage = miles.parse(form.get("mileage"));
    if (mileage == null) throw new Error("Type the miles on the odometer.");
    await withBrandDataTransaction(dataContext, async (tx) => {
      const vehicle = await ensureIsuzu(tx, dataContext.brandId);
      await tx.vehicle.update({ where: { id: vehicle.id }, data: { mileage, mileageAt: new Date() } });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/isuzu", "layout");
  return { saved: true };
}

const taskSchema = z.object({
  item: z.string().min(1).max(60),
  task: z.string().min(1).max(60),
  answer: z.string().max(5000).optional(),
  done: z.enum(["true", "false"]).optional(),
});

/** One plan line: its answer or notes, or its done tick. */
export async function saveTask(_prev: SaveState, form: FormData): Promise<SaveState> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const input = taskSchema.parse(Object.fromEntries(form));
    await withBrandDataTransaction(dataContext, async (tx) => {
      const vehicle = await ensureIsuzu(tx, dataContext.brandId);
      const item = await tx.vehicleItem.findUniqueOrThrow({ where: { vehicleId_kind_slug: { vehicleId: vehicle.id, kind: "repair", slug: input.item } }, select: { id: true } });
      await tx.vehicleTask.update({
        where: { itemId_slug: { itemId: item.id, slug: input.task } },
        data: {
          ...(input.answer !== undefined ? { answer: input.answer.trim() } : {}),
          ...(input.done !== undefined ? { done: input.done === "true" } : {}),
        },
      });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/isuzu", "layout");
  return { saved: true };
}
