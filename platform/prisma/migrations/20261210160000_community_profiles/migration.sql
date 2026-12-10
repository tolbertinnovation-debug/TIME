-- AlterTable
ALTER TABLE "user" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "photoAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "user_photo" (
    "userId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_photo_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "user_block" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_block_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateTable
CREATE TABLE "person_report" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT,
    "reportedId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "quote" TEXT,
    "handledAt" TIMESTAMP(3),
    "handledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_message" (
    "id" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "announcement" BOOLEAN NOT NULL DEFAULT false,
    "replyToId" TEXT,
    "pinnedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_read" (
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_read_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "user_block_blockedId_idx" ON "user_block"("blockedId");

-- CreateIndex
CREATE INDEX "person_report_handledAt_createdAt_idx" ON "person_report"("handledAt", "createdAt");

-- CreateIndex
CREATE INDEX "person_report_reportedId_idx" ON "person_report"("reportedId");

-- CreateIndex
CREATE INDEX "community_message_createdAt_idx" ON "community_message"("createdAt");

-- CreateIndex
CREATE INDEX "community_message_updatedAt_idx" ON "community_message"("updatedAt");

-- CreateIndex
CREATE INDEX "community_message_authorId_createdAt_idx" ON "community_message"("authorId", "createdAt");

-- AddForeignKey
ALTER TABLE "user_photo" ADD CONSTRAINT "user_photo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_block" ADD CONSTRAINT "user_block_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_block" ADD CONSTRAINT "user_block_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_report" ADD CONSTRAINT "person_report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_report" ADD CONSTRAINT "person_report_reportedId_fkey" FOREIGN KEY ("reportedId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_report" ADD CONSTRAINT "person_report_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_message" ADD CONSTRAINT "community_message_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_message" ADD CONSTRAINT "community_message_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "community_message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_read" ADD CONSTRAINT "community_read_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

