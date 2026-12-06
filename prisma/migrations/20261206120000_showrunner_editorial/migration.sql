-- Editorial layer (Tom, 2026-12-06): moments Tom tells Johnny about, Johnny's take, and storylines. Brand-scoped.
-- CreateTable
CREATE TABLE "ShowrunnerMoment" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "assessment" JSONB,
    "decision" TEXT,
    "decidedAt" TIMESTAMP(3),
    "storyId" TEXT,
    "planId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShowrunnerMoment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShowrunnerStory" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "question" TEXT,
    "threads" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "state" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShowrunnerStory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShowrunnerMoment_brandId_createdAt_idx" ON "ShowrunnerMoment"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "ShowrunnerMoment_storyId_idx" ON "ShowrunnerMoment"("storyId");

-- CreateIndex
CREATE INDEX "ShowrunnerMoment_planId_idx" ON "ShowrunnerMoment"("planId");

-- CreateIndex
CREATE INDEX "ShowrunnerStory_brandId_state_idx" ON "ShowrunnerStory"("brandId", "state");

-- AddForeignKey
ALTER TABLE "ShowrunnerMoment" ADD CONSTRAINT "ShowrunnerMoment_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShowrunnerMoment" ADD CONSTRAINT "ShowrunnerMoment_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "ShowrunnerStory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShowrunnerMoment" ADD CONSTRAINT "ShowrunnerMoment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ShowrunnerPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShowrunnerStory" ADD CONSTRAINT "ShowrunnerStory_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Moments and storylines stay private to the active brand, including direct table access.
ALTER TABLE "ShowrunnerMoment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShowrunnerMoment" FORCE ROW LEVEL SECURITY;
CREATE POLICY showrunner_moment_brand_context ON "ShowrunnerMoment"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "ShowrunnerStory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShowrunnerStory" FORCE ROW LEVEL SECURITY;
CREATE POLICY showrunner_story_brand_context ON "ShowrunnerStory"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
