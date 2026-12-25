-- CreateEnum
CREATE TYPE "CallKind" AS ENUM ('VOICE', 'VIDEO');

-- CreateTable
CREATE TABLE "class_call" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "kind" "CallKind" NOT NULL,
    "room" TEXT NOT NULL,
    "startedById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "class_call_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "class_call_classId_startedAt_idx" ON "class_call"("classId", "startedAt");

-- AddForeignKey
ALTER TABLE "class_call" ADD CONSTRAINT "class_call_classId_fkey" FOREIGN KEY ("classId") REFERENCES "course_class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_call" ADD CONSTRAINT "class_call_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
