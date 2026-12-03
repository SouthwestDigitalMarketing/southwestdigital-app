-- Plan a video (Tom, 2026-12-03): Johnny's pre-production plans, brand-scoped like the other Showrunner tables.
-- CreateTable
CREATE TABLE "ShowrunnerPlan" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "concept" TEXT NOT NULL,
    "versions" JSONB NOT NULL DEFAULT '[]',
    "picked" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShowrunnerPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShowrunnerPlan_brandId_updatedAt_idx" ON "ShowrunnerPlan"("brandId", "updatedAt");

-- AddForeignKey
ALTER TABLE "ShowrunnerPlan" ADD CONSTRAINT "ShowrunnerPlan_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Plans stay private to the active brand, including direct table access.
ALTER TABLE "ShowrunnerPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShowrunnerPlan" FORCE ROW LEVEL SECURITY;
CREATE POLICY showrunner_plan_brand_context ON "ShowrunnerPlan"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
