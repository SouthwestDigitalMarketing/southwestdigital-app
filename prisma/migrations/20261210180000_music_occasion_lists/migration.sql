-- Named set lists for occasions (blues night, Christmas, open mic jam, top 40) beside the wedding list.
ALTER TABLE "MusicSetList" ADD COLUMN "lists" JSONB NOT NULL DEFAULT '[]';
