-- CreateTable
CREATE TABLE "RunSheetSop" (
    "path" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "body" TEXT NOT NULL,
    "sha" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunSheetSop_pkey" PRIMARY KEY ("path")
);

-- CreateTable
CREATE TABLE "RunSheetKind" (
    "key" TEXT NOT NULL,
    "sopPath" TEXT,
    "trust" TEXT NOT NULL DEFAULT 'manual',
    "trustedAt" TIMESTAMP(3),
    "trustedBy" TEXT,
    "trustedSha" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RunSheetKind_pkey" PRIMARY KEY ("key")
);

