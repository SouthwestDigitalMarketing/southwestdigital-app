-- Request changes and Clips on this video on the episode page (Tom, 2026-12-02). Additive.
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "changeRequest" TEXT;
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "changeRequestedAt" TIMESTAMP(3);
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "changes" JSONB;
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "footage" JSONB;
