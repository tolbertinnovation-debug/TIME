-- AlterTable
ALTER TABLE "class_call" ALTER COLUMN "classId" DROP NOT NULL;
ALTER TABLE "class_call" ADD COLUMN "conversationId" TEXT;

-- CreateIndex
CREATE INDEX "class_call_conversationId_startedAt_idx" ON "class_call"("conversationId", "startedAt");

-- AddForeignKey
ALTER TABLE "class_call" ADD CONSTRAINT "class_call_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
