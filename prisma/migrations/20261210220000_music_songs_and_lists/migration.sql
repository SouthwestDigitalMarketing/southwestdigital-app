-- Songs become records with charts and backing tracks; named set lists become rows in play order (Tom, 2026-12-10).

-- CreateTable
CREATE TABLE "MusicSong" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL DEFAULT '',
    "key" TEXT NOT NULL DEFAULT '',
    "numbersKey" TEXT NOT NULL DEFAULT '',
    "tempo" INTEGER,
    "feel" TEXT NOT NULL DEFAULT '',
    "chart" TEXT NOT NULL DEFAULT '',
    "countIn" INTEGER NOT NULL DEFAULT 1,
    "firstBarAt" DOUBLE PRECISION,
    "backingUrl" TEXT NOT NULL DEFAULT '',
    "originalUrl" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicSong_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusicList" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusicListSong" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "songId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "MusicListSong_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MusicSong_brandId_title_idx" ON "MusicSong"("brandId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "MusicList_brandId_name_key" ON "MusicList"("brandId", "name");

-- CreateIndex
CREATE INDEX "MusicListSong_listId_position_idx" ON "MusicListSong"("listId", "position");

-- CreateIndex
CREATE INDEX "MusicListSong_songId_idx" ON "MusicListSong"("songId");

-- CreateIndex
CREATE UNIQUE INDEX "MusicListSong_listId_songId_key" ON "MusicListSong"("listId", "songId");

-- AddForeignKey
ALTER TABLE "MusicSong" ADD CONSTRAINT "MusicSong_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicList" ADD CONSTRAINT "MusicList_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicListSong" ADD CONSTRAINT "MusicListSong_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicListSong" ADD CONSTRAINT "MusicListSong_listId_fkey" FOREIGN KEY ("listId") REFERENCES "MusicList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicListSong" ADD CONSTRAINT "MusicListSong_songId_fkey" FOREIGN KEY ("songId") REFERENCES "MusicSong"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Move the named lists kept in MusicSetList.lists (JSON, added earlier today) into the new tables.
INSERT INTO "MusicList" ("id", "brandId", "name", "position", "updatedAt")
SELECT l.value->>'id', s."brandId", l.value->>'name', (l.ordinality - 1)::int, CURRENT_TIMESTAMP
FROM "MusicSetList" s, jsonb_array_elements(s."lists") WITH ORDINALITY AS l(value, ordinality)
WHERE coalesce(l.value->>'id', '') <> '' AND coalesce(trim(l.value->>'name'), '') <> ''
ON CONFLICT DO NOTHING;

INSERT INTO "MusicSong" ("id", "brandId", "title", "artist", "notes", "updatedAt")
SELECT g.value->>'id', s."brandId", g.value->>'title', coalesce(g.value->>'artist', ''), coalesce(g.value->>'note', ''), CURRENT_TIMESTAMP
FROM "MusicSetList" s, jsonb_array_elements(s."lists") AS l(value), jsonb_array_elements(coalesce(l.value->'songs', '[]'::jsonb)) AS g(value)
WHERE coalesce(g.value->>'id', '') <> '' AND coalesce(trim(g.value->>'title'), '') <> ''
  AND EXISTS (SELECT 1 FROM "MusicList" m WHERE m."id" = l.value->>'id')
ON CONFLICT DO NOTHING;

INSERT INTO "MusicListSong" ("id", "brandId", "listId", "songId", "position")
SELECT md5((l.value->>'id') || ':' || (g.value->>'id')), s."brandId", l.value->>'id', g.value->>'id', (g.ordinality - 1)::int
FROM "MusicSetList" s, jsonb_array_elements(s."lists") AS l(value),
     jsonb_array_elements(coalesce(l.value->'songs', '[]'::jsonb)) WITH ORDINALITY AS g(value, ordinality)
WHERE EXISTS (SELECT 1 FROM "MusicList" m WHERE m."id" = l.value->>'id')
  AND EXISTS (SELECT 1 FROM "MusicSong" t WHERE t."id" = g.value->>'id')
ON CONFLICT DO NOTHING;

ALTER TABLE "MusicSetList" DROP COLUMN "lists";

ALTER TABLE "MusicSong" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MusicSong" FORCE ROW LEVEL SECURITY;
CREATE POLICY music_song_brand_context ON "MusicSong"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "MusicList" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MusicList" FORCE ROW LEVEL SECURITY;
CREATE POLICY music_list_brand_context ON "MusicList"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "MusicListSong" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MusicListSong" FORCE ROW LEVEL SECURITY;
CREATE POLICY music_list_song_brand_context ON "MusicListSong"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
