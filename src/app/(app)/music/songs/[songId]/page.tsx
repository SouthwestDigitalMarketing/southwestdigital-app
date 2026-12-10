import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { SONG_SELECT } from "@/lib/music/data";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { SongClient } from "./SongClient";

export const dynamic = "force-dynamic";

/** One song (Tom, 2026-12-10): what it takes to learn it and play it on stage. */
export default async function MusicSongPage({ params, searchParams }: { params: Promise<{ songId: string }>; searchParams: Promise<{ list?: string }> }) {
  const [{ songId }, { list }] = await Promise.all([params, searchParams]);
  const { dataContext } = await requireStaffBrand();
  const song = await withBrandDataTransaction(dataContext, (tx) =>
    tx.musicSong.findFirst({ where: { id: songId, brandId: dataContext.brandId }, select: { ...SONG_SELECT, lists: { select: { list: { select: { id: true, name: true } } } } } }),
  );
  if (!song) notFound();
  const { lists, ...fields } = song;
  return <SongClient song={fields} lists={lists.map((l) => l.list)} backTo={list && lists.some((l) => l.list.id === list) ? list : null} />;
}
