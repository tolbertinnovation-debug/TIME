-- AlterTable
ALTER TABLE "course_class" ADD COLUMN     "chatLocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "class_chat_message" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "replyToId" TEXT,
    "pinnedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_chat_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_chat_read" (
    "classId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_chat_read_pkey" PRIMARY KEY ("classId","userId")
);

-- CreateIndex
CREATE INDEX "class_chat_message_classId_createdAt_idx" ON "class_chat_message"("classId", "createdAt");

-- CreateIndex
CREATE INDEX "class_chat_message_classId_updatedAt_idx" ON "class_chat_message"("classId", "updatedAt");

-- CreateIndex
CREATE INDEX "class_chat_read_userId_idx" ON "class_chat_read"("userId");

-- AddForeignKey
ALTER TABLE "class_chat_message" ADD CONSTRAINT "class_chat_message_classId_fkey" FOREIGN KEY ("classId") REFERENCES "course_class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_chat_message" ADD CONSTRAINT "class_chat_message_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_chat_message" ADD CONSTRAINT "class_chat_message_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "class_chat_message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_chat_read" ADD CONSTRAINT "class_chat_read_classId_fkey" FOREIGN KEY ("classId") REFERENCES "course_class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_chat_read" ADD CONSTRAINT "class_chat_read_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

