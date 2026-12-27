import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadList } from "@/lib/music/data";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { ListClient } from "./ListClient";

export const dynamic = "force-dynamic";

/** One set list (Tom, 2026-12-10): songs in play order, add by typing, pasting or a spreadsheet, then Go. */
export default async function MusicListPage({ params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params;
  const { dataContext } = await requireStaffBrand();
  const data = await withBrandDataTransaction(dataContext, async (tx) => ({
    list: await loadList(tx, dataContext.brandId, listId),
    library: await tx.musicSong.findMany({ where: { brandId: dataContext.brandId }, orderBy: { title: "asc" }, select: { id: true, title: true, artist: true } }),
    lists: await tx.musicList.findMany({ where: { brandId: dataContext.brandId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } }),
  }));
  if (!data.list) notFound();
  return <ListClient list={data.list} library={data.library} otherLists={data.lists.filter((l) => l.id !== listId)} />;
}
