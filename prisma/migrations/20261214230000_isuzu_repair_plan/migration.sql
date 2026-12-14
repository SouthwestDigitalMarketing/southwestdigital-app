-- Isuzu repair plans (Tom, 2026-12-14): the transmission swap as stages of questions, checks and steps.

-- CreateTable
CREATE TABLE "VehicleTask" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "group" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "answer" TEXT NOT NULL DEFAULT '',
    "done" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VehicleTask_itemId_slug_key" ON "VehicleTask"("itemId", "slug");

-- CreateIndex
CREATE INDEX "VehicleTask_brandId_itemId_stage_position_idx" ON "VehicleTask"("brandId", "itemId", "stage", "position");

-- AddForeignKey
ALTER TABLE "VehicleTask" ADD CONSTRAINT "VehicleTask_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleTask" ADD CONSTRAINT "VehicleTask_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "VehicleItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VehicleTask" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VehicleTask" FORCE ROW LEVEL SECURITY;
CREATE POLICY vehicle_task_brand_context ON "VehicleTask"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
