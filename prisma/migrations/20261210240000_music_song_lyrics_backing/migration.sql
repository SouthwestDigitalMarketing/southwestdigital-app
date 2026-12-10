-- Song page: history and versions, lyrics (Tom's private copy), AI chart drafts, and backing-track requests for Ardour (Tom, 2026-12-10).
ALTER TABLE "MusicSong" ADD COLUMN "lyrics" TEXT NOT NULL DEFAULT '',
ADD COLUMN "chartDraft" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "backingStatus" TEXT NOT NULL DEFAULT '',
ADD COLUMN "backingRequestedAt" TIMESTAMP(3),
ADD COLUMN "backingNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN "writers" TEXT NOT NULL DEFAULT '',
ADD COLUMN "firstRecorded" TEXT NOT NULL DEFAULT '',
ADD COLUMN "history" TEXT NOT NULL DEFAULT '',
ADD COLUMN "versions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "infoSources" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "infoAt" TIMESTAMP(3);
