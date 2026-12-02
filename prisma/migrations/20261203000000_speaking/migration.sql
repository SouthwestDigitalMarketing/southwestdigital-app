-- Speaking engagements (Tom, 2026-12-02): opportunities, activity log, leads per talk,
-- outreach drafts (never sent by SWapp) and per-brand settings. Additive only.

-- CreateTable
CREATE TABLE "SpeakingOpportunity" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'other',
    "format" TEXT,
    "city" TEXT,
    "meetingCadence" TEXT,
    "meetingDayTime" TEXT,
    "venue" TEXT,
    "virtualLink" TEXT,
    "audience" TEXT,
    "audienceSize" INTEGER,
    "howTheyBook" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "contactFormUrl" TEXT,
    "sourceUrl" TEXT,
    "channel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'researching',
    "priority" INTEGER NOT NULL DEFAULT 3,
    "talkTitle" TEXT,
    "eventDate" TIMESTAMP(3),
    "eventMinutes" INTEGER,
    "lastContactAt" TEXT,
    "nextFollowUp" TEXT,
    "nextAction" TEXT,
    "followUpCount" INTEGER NOT NULL DEFAULT 0,
    "leadSource" TEXT,
    "leadsGenerated" INTEGER NOT NULL DEFAULT 0,
    "clientsWon" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "contactId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingOpportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingActivity" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "actor" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpeakingActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingLead" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpeakingLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingDraft" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "toEmail" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "handedOffAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingSettings" (
    "brandId" TEXT NOT NULL,
    "weeklyTarget" INTEGER NOT NULL DEFAULT 2,
    "feedVersion" INTEGER NOT NULL DEFAULT 0,
    "feedUserId" TEXT,
    "bookingUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingSettings_pkey" PRIMARY KEY ("brandId")
);

-- CreateIndex
CREATE INDEX "SpeakingOpportunity_brandId_status_nextFollowUp_idx" ON "SpeakingOpportunity"("brandId", "status", "nextFollowUp");

-- CreateIndex
CREATE INDEX "SpeakingOpportunity_brandId_eventDate_idx" ON "SpeakingOpportunity"("brandId", "eventDate");

-- CreateIndex
CREATE INDEX "SpeakingOpportunity_brandId_organization_idx" ON "SpeakingOpportunity"("brandId", "organization");

-- CreateIndex
CREATE INDEX "SpeakingActivity_brandId_opportunityId_at_idx" ON "SpeakingActivity"("brandId", "opportunityId", "at");

-- CreateIndex
CREATE INDEX "SpeakingLead_brandId_leadId_idx" ON "SpeakingLead"("brandId", "leadId");

-- CreateIndex
CREATE UNIQUE INDEX "SpeakingLead_opportunityId_leadId_key" ON "SpeakingLead"("opportunityId", "leadId");

-- CreateIndex
CREATE INDEX "SpeakingDraft_brandId_status_idx" ON "SpeakingDraft"("brandId", "status");

-- AddForeignKey
ALTER TABLE "SpeakingOpportunity" ADD CONSTRAINT "SpeakingOpportunity_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingOpportunity" ADD CONSTRAINT "SpeakingOpportunity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingActivity" ADD CONSTRAINT "SpeakingActivity_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "SpeakingOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingLead" ADD CONSTRAINT "SpeakingLead_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "SpeakingOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingLead" ADD CONSTRAINT "SpeakingLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "MeetingLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingDraft" ADD CONSTRAINT "SpeakingDraft_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "SpeakingOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingSettings" ADD CONSTRAINT "SpeakingSettings_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Brand row-level security, as for VanHunt.
ALTER TABLE "SpeakingOpportunity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingOpportunity" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_opportunity_brand_context ON "SpeakingOpportunity"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "SpeakingActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingActivity" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_activity_brand_context ON "SpeakingActivity"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "SpeakingLead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingLead" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_lead_brand_context ON "SpeakingLead"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "SpeakingDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingDraft" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_draft_brand_context ON "SpeakingDraft"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

ALTER TABLE "SpeakingSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY speaking_settings_brand_context ON "SpeakingSettings"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));

