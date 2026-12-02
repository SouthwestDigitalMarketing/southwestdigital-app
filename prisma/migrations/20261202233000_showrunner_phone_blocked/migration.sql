-- Phone is blocking background uploads (Tom, 2026-12-02).
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "phoneBlocked" BOOLEAN NOT NULL DEFAULT false;
