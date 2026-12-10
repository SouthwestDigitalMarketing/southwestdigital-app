import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { parseLists } from "@/lib/music/occasionLists";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { ListClient } from "../ListsClient";

export const dynamic = "force-dynamic";

/** One named set list (Tom, 2026-12-10): its songs in play order. */
export default async function MusicListPage({ params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params;
  const { dataContext } = await requireStaffBrand();
  const row = await withBrandDataTransaction(dataContext, (tx) =>
    tx.musicSetList.findUnique({ where: { brandId: dataContext.brandId }, select: { lists: true } }),
  );
  const list = row ? parseLists(row.lists).find((l) => l.id === listId) : undefined;
  if (!list) notFound();
  return <ListClient list={list} />;
}
