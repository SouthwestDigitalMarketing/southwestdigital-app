-- Ideas (Tom, 2026-12-03): video ideas kept so they are not forgotten, brand-scoped like the other Showrunner tables.
-- CreateTable
CREATE TABLE "ShowrunnerIdea" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "note" TEXT,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "planId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShowrunnerIdea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShowrunnerIdea_brandId_archivedAt_idx" ON "ShowrunnerIdea"("brandId", "archivedAt");

-- CreateIndex
CREATE INDEX "ShowrunnerIdea_planId_idx" ON "ShowrunnerIdea"("planId");

-- AddForeignKey
ALTER TABLE "ShowrunnerIdea" ADD CONSTRAINT "ShowrunnerIdea_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShowrunnerIdea" ADD CONSTRAINT "ShowrunnerIdea_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ShowrunnerPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Ideas stay private to the active brand, including direct table access.
ALTER TABLE "ShowrunnerIdea" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShowrunnerIdea" FORCE ROW LEVEL SECURITY;
CREATE POLICY showrunner_idea_brand_context ON "ShowrunnerIdea"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
