-- Two-part episodes (Tom, 2026-12-06): Part 2 (the solution) points to Part 1 (the problem) and carries the plan.
-- AlterTable
ALTER TABLE "ShowrunnerPlan" ADD COLUMN "partOneId" TEXT;
ALTER TABLE "ShowrunnerPlan" ADD COLUMN "solution" JSONB;

-- CreateIndex
CREATE INDEX "ShowrunnerPlan_partOneId_idx" ON "ShowrunnerPlan"("partOneId");

-- AddForeignKey
ALTER TABLE "ShowrunnerPlan" ADD CONSTRAINT "ShowrunnerPlan_partOneId_fkey" FOREIGN KEY ("partOneId") REFERENCES "ShowrunnerPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
