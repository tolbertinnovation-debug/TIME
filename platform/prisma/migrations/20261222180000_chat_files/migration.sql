-- Photos and voice notes sent in chats.
CREATE TABLE "chat_file" (
  "id" TEXT NOT NULL,
  "uploaderId" TEXT,
  "kind" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "seconds" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_file_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "chat_file_uploaderId_createdAt_idx" ON "chat_file"("uploaderId", "createdAt");
ALTER TABLE "chat_file" ADD CONSTRAINT "chat_file_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "conversation_message" ADD COLUMN "fileId" TEXT;
ALTER TABLE "class_chat_message" ADD COLUMN "fileId" TEXT;
ALTER TABLE "community_message" ADD COLUMN "fileId" TEXT;
CREATE INDEX "conversation_message_fileId_idx" ON "conversation_message"("fileId");
CREATE INDEX "class_chat_message_fileId_idx" ON "class_chat_message"("fileId");
CREATE INDEX "community_message_fileId_idx" ON "community_message"("fileId");
ALTER TABLE "conversation_message" ADD CONSTRAINT "conversation_message_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "chat_file"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "class_chat_message" ADD CONSTRAINT "class_chat_message_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "chat_file"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "community_message" ADD CONSTRAINT "community_message_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "chat_file"("id") ON DELETE SET NULL ON UPDATE CASCADE;
