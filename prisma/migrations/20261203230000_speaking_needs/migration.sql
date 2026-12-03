-- AlterTable
ALTER TABLE "SpeakingOpportunity" ADD COLUMN     "needs" JSONB,
ADD COLUMN     "needsSource" TEXT,
ADD COLUMN     "needsUpdatedAt" TIMESTAMP(3);

