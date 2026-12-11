-- AlterTable
ALTER TABLE "intake" ADD COLUMN     "opensOn" DATE;

-- CreateTable
CREATE TABLE "course_interest" (
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_interest_pkey" PRIMARY KEY ("userId","courseId")
);

-- CreateIndex
CREATE INDEX "course_interest_courseId_idx" ON "course_interest"("courseId");

-- AddForeignKey
ALTER TABLE "course_interest" ADD CONSTRAINT "course_interest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_interest" ADD CONSTRAINT "course_interest_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

