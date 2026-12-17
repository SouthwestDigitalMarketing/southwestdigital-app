-- CreateTable
CREATE TABLE "RunSheetPriority" (
    "target" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "setBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "fingerprint" TEXT,
    "judgedAt" TIMESTAMP(3),
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previous" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RunSheetPriority_pkey" PRIMARY KEY ("target")
);

