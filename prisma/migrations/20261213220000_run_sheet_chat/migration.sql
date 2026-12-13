-- CreateTable
CREATE TABLE "RunSheetChat" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RunSheetChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RunSheetMessage" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'answered',
    "actions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunSheetMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RunSheetChat_itemId_key" ON "RunSheetChat"("itemId");

-- CreateIndex
CREATE INDEX "RunSheetMessage_status_createdAt_idx" ON "RunSheetMessage"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RunSheetMessage_chatId_createdAt_idx" ON "RunSheetMessage"("chatId", "createdAt");

-- AddForeignKey
ALTER TABLE "RunSheetMessage" ADD CONSTRAINT "RunSheetMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "RunSheetChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

