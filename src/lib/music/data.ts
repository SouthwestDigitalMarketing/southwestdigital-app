import "server-only";

import type { Prisma } from "@prisma/client";

/** What the Music screens show for one song (also what stage mode plays). */
export const SONG_SELECT = {
  id: true, title: true, artist: true, key: true, numbersKey: true, tempo: true, feel: true, chart: true,
  countIn: true, firstBarAt: true, backingUrl: true, originalUrl: true, notes: true, lyrics: true, chartDraft: true,
  backingStatus: true, backingNote: true, writers: true, firstRecorded: true, history: true, versions: true, infoSources: true, infoAt: true,
  year: true, album: true, genre: true, energy: true, lyricRating: true, venues: true, tagsDraft: true, vocals: true,
} satisfies Prisma.MusicSongSelect;
export type SongView = Prisma.MusicSongGetPayload<{ select: typeof SONG_SELECT }>;

export async function loadLists(tx: Prisma.TransactionClient, brandId: string) {
  return tx.musicList.findMany({
    where: { brandId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, songs: { orderBy: { position: "asc" }, select: { song: { select: { title: true } } } } },
  });
}

export async function loadList(tx: Prisma.TransactionClient, brandId: string, listId: string) {
  const list = await tx.musicList.findFirst({
    where: { id: listId, brandId },
    select: { id: true, name: true, songs: { orderBy: { position: "asc" }, select: { song: { select: SONG_SELECT } } } },
  });
  return list ? { id: list.id, name: list.name, songs: list.songs.map((r) => r.song) } : null;
}
