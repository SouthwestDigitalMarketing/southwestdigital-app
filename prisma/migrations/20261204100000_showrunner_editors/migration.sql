-- Editors' room (Tom, 2026-12-04): AI editors' notes on each cut, and the Run editors request.
-- AlterTable
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "editors" JSONB,
ADD COLUMN "editorsRequestedAt" TIMESTAMP(3);
