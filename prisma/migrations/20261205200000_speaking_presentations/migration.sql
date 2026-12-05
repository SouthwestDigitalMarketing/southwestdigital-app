-- CreateTable
CREATE TABLE "SpeakingPresentation" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "topic" TEXT,
    "audience" TEXT,
    "summary" TEXT,
    "lengths" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "slidesUrl" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingPresentation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SpeakingPresentation_brandId_status_sortOrder_idx" ON "SpeakingPresentation"("brandId", "status", "sortOrder");

-- AddForeignKey
ALTER TABLE "SpeakingPresentation" ADD CONSTRAINT "SpeakingPresentation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row-level security, as the other Speaking tables.
ALTER TABLE "SpeakingPresentation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingPresentation" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_presentation_brand_context ON "SpeakingPresentation"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
