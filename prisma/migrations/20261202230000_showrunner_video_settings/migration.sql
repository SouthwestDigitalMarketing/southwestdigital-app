-- Instructions and Full auto on the episode page (Tom, 2026-12-02).
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "instructions" TEXT;
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "fullAuto" BOOLEAN;
ALTER TABLE "ShowrunnerVideoStatus" ADD COLUMN "settingsRequestedAt" TIMESTAMP(3);
