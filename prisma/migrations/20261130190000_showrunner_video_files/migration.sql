-- Per-clip send status on a phone batch (Tom, 2026-11-30).
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "files" JSONB;
