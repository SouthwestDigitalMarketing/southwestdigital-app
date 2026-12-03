import "server-only";

import type { BrandDataContext } from "@/lib/tenancy/context";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { isIdeaId, sortIdeas, type Idea } from "./ideas";

export const ideaSelect = { id: true, text: true, note: true, starred: true, archivedAt: true, planId: true, createdAt: true } as const;

export function shapeIdea(row: {
  id: string;
  text: string;
  note: string | null;
  starred: boolean;
  archivedAt: Date | null;
  planId: string | null;
  createdAt: Date;
}): Idea {
  return { ...row, archivedAt: row.archivedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString() };
}

/** Every idea for the channel, archived ones included (the page hides them until "Show archived"). */
export async function listIdeas(context: BrandDataContext, take = 500): Promise<Idea[]> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerIdea.findMany({ where: { brandId: context.brandId }, orderBy: [{ starred: "desc" }, { createdAt: "desc" }], take, select: ideaSelect }),
  );
  return sortIdeas(rows.map(shapeIdea));
}

export async function loadIdea(context: BrandDataContext, id: string): Promise<Idea | null> {
  if (!isIdeaId(id)) return null;
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerIdea.findFirst({ where: { id, brandId: context.brandId }, select: ideaSelect }),
  );
  return row ? shapeIdea(row) : null;
}
