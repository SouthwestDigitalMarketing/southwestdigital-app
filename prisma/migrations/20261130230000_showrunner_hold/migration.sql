-- More coming: hold a video before the render until more clips arrive (Tom, 2026-11-30).
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "held" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "holdRequestedAt" TIMESTAMP(3);
