-- CreateTable
CREATE TABLE "assistant_question" (
    "id" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assistant_question_visitor_createdAt_idx" ON "assistant_question"("visitor", "createdAt");

-- CreateIndex
CREATE INDEX "assistant_question_createdAt_idx" ON "assistant_question"("createdAt");

