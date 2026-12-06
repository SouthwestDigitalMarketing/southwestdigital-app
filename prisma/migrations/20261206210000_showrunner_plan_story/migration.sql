-- Storyline-driven videos (Tom, 2026-12-06): a video remembers the storyline it was started on.
-- AlterTable
ALTER TABLE "ShowrunnerPlan" ADD COLUMN "storyId" TEXT;

-- CreateIndex
CREATE INDEX "ShowrunnerPlan_storyId_idx" ON "ShowrunnerPlan"("storyId");

-- AddForeignKey
ALTER TABLE "ShowrunnerPlan" ADD CONSTRAINT "ShowrunnerPlan_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "ShowrunnerStory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
