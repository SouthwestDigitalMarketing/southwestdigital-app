-- Video phases page (Tom, 2026-12-05): Tom's per-phase choices on a plan.
-- AlterTable
ALTER TABLE "ShowrunnerPlan" ADD COLUMN "phases" JSONB;

-- Map step (Tom, 2026-12-05): search demand and the live channel map on the studio.
-- AlterTable
ALTER TABLE "ShowrunnerStudio" ADD COLUMN "searchDemand" JSONB;
ALTER TABLE "ShowrunnerStudio" ADD COLUMN "channelMap" JSONB;
