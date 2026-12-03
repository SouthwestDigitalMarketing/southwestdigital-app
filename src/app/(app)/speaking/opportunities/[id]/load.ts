import { notFound } from "next/navigation";
import { cache } from "react";
import { requireStaffBrand } from "@/lib/brands/staff";
import { getOpportunity } from "@/lib/speaking/store";

/** One read per request: the header (layout) and the open tab share it. */
export const loadOpportunity = cache(async (id: string) => {
  const { dataContext, session } = await requireStaffBrand();
  const row = await getOpportunity(dataContext, id);
  if (!row) notFound();
  return { row, dataContext, session };
});
