-- AlterTable
ALTER TABLE "SpeakingOpportunity" ADD COLUMN     "applicationDeadline" TEXT,
ADD COLUMN     "applicationUrl" TEXT,
ADD COLUMN     "audienceFit" INTEGER,
ADD COLUMN     "costNotes" TEXT,
ADD COLUMN     "intent" TEXT,
ADD COLUMN     "introducedById" TEXT,
ADD COLUMN     "nextEventAt" TIMESTAMP(3),
ADD COLUMN     "recording" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "speakerAdmission" TEXT,
ADD COLUMN     "topic" TEXT;

-- AlterTable
ALTER TABLE "SpeakingSettings" ADD COLUMN     "dailyCallTarget" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "monthlyContactTarget" INTEGER NOT NULL DEFAULT 25;

-- AddForeignKey
ALTER TABLE "SpeakingOpportunity" ADD CONSTRAINT "SpeakingOpportunity_introducedById_fkey" FOREIGN KEY ("introducedById") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

