-- Who sings (Tom, 2026-12-29): "sing" when Tom sings the song, "guitar" when he only plays guitar.
ALTER TABLE "MusicSong" ADD COLUMN "vocals" TEXT NOT NULL DEFAULT '';
