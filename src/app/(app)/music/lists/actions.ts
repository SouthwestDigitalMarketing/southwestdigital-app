"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { changeLists, parseLists } from "@/lib/music/occasionLists";
import { withBrandDataTransaction } from "@/lib/tenancy/context";

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the details.";
  if (error instanceof Error && !(error instanceof Prisma.PrismaClientKnownRequestError)) return error.message;
  return "That did not save. Try again.";
}

/** Authorize, set the RLS context, make sure the brand's row exists, lock it, then change one list. */
export async function changeListAction(change: unknown): Promise<{ error?: string; listId?: string | null }> {
  const { dataContext } = await requireStaffBrandOrThrow();
  let listId: string | null = null;
  try {
    await withBrandDataTransaction(dataContext, async (tx) => {
      // The wedding list may not be started yet; its empty songs keep the Start button.
      await tx.musicSetList.upsert({ where: { brandId: dataContext.brandId }, create: { brandId: dataContext.brandId }, update: {} });
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "MusicSetList" WHERE "brandId" = ${dataContext.brandId} FOR UPDATE`;
      const row = await tx.musicSetList.findUniqueOrThrow({ where: { id: locked[0].id } });
      const result = changeLists(parseLists(row.lists), change);
      listId = result.listId;
      await tx.musicSetList.update({ where: { id: row.id }, data: { lists: result.lists as unknown as Prisma.InputJsonValue } });
    });
  } catch (error) { return { error: reason(error) }; }
  revalidatePath("/music/lists", "layout");
  return { listId };
}
