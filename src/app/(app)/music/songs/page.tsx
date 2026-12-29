import { requireStaffBrand } from "@/lib/brands/staff";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { SongsClient } from "./SongsClient";

export const dynamic = "force-dynamic";

/** Songs (Tom, 2026-12-10): every song on any list, each with a page to learn it and play it. */
export default async function MusicSongsPage() {
  const { dataContext } = await requireStaffBrand();
  const { songs, lists } = await withBrandDataTransaction(dataContext, async (tx) => ({
    lists: await tx.musicList.findMany({ where: { brandId: dataContext.brandId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } }),
    songs: await tx.musicSong.findMany({
      where: { brandId: dataContext.brandId },
      orderBy: { title: "asc" },
      select: { id: true, title: true, artist: true, key: true, tempo: true, chart: true, backingUrl: true, infoAt: true, firstRecorded: true, year: true, album: true, genre: true, energy: true, lyricRating: true, venues: true, tagsDraft: true, vocals: true, lists: { select: { list: { select: { name: true } } } } },
    }),
  }));
  return (
    <SongsClient
      songs={songs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, key: s.key, tempo: s.tempo, hasChart: Boolean(s.chart), hasBacking: Boolean(s.backingUrl), hasInfo: Boolean(s.infoAt), firstRecorded: s.firstRecorded, year: s.year, album: s.album, genre: s.genre, energy: s.energy, lyricRating: s.lyricRating, venues: s.venues, tagsDraft: s.tagsDraft, vocals: s.vocals, lists: s.lists.map((l) => l.list.name) }))}
      lists={lists}
    />
  );
}
