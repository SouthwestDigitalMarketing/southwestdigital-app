-- Song tags (Tom, 2026-12-29): year, album, genre, energy, lyrics rating and the venues a song fits.
ALTER TABLE "MusicSong" ADD COLUMN "year" INTEGER,
ADD COLUMN "album" TEXT NOT NULL DEFAULT '',
ADD COLUMN "genre" TEXT NOT NULL DEFAULT '',
ADD COLUMN "energy" TEXT NOT NULL DEFAULT '',
ADD COLUMN "lyricRating" TEXT NOT NULL DEFAULT '',
ADD COLUMN "venues" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "tagsDraft" BOOLEAN NOT NULL DEFAULT false;
