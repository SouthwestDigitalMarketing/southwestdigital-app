import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadList, SONG_SELECT } from "@/lib/music/data";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { StageClient } from "./StageClient";

export const dynamic = "force-dynamic";

/** Stage mode (Tom, 2026-12-10): phone on a stand, press Go, backing track plays and the chart follows. */
export default async function MusicStagePage({ searchParams }: { searchParams: Promise<{ list?: string; song?: string }> }) {
  const { list: listId, song: songId } = await searchParams;
  const { dataContext } = await requireStaffBrand();
  const data = await withBrandDataTransaction(dataContext, async (tx) => {
    const list = listId ? await loadList(tx, dataContext.brandId, listId) : null;
    if (list?.songs.length && (!songId || list.songs.some((s) => s.id === songId))) return { list, start: Math.max(0, list.songs.findIndex((s) => s.id === songId)) };
    const song = songId ? await tx.musicSong.findFirst({ where: { id: songId, brandId: dataContext.brandId }, select: SONG_SELECT }) : null;
    return song ? { list: { id: null, name: "Practice", songs: [song] }, start: 0 } : null;
  });
  if (!data) notFound();
  return <StageClient listId={data.list.id} name={data.list.name} songs={data.list.songs} start={data.start} />;
}
