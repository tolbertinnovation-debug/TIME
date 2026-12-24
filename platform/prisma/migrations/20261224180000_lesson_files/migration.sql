-- Photos, documents, videos and recordings in lessons, kept in parts.
CREATE TABLE "lesson_file" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT,
    "uploaderId" TEXT,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "seconds" INTEGER,
    "wave" TEXT,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lesson_file_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "lesson_file_part" (
    "fileId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    CONSTRAINT "lesson_file_part_pkey" PRIMARY KEY ("fileId", "n")
);
CREATE INDEX "lesson_file_lessonId_sort_idx" ON "lesson_file"("lessonId", "sort");
CREATE INDEX "lesson_file_uploaderId_createdAt_idx" ON "lesson_file"("uploaderId", "createdAt");
ALTER TABLE "lesson_file" ADD CONSTRAINT "lesson_file_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_file" ADD CONSTRAINT "lesson_file_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "lesson_file_part" ADD CONSTRAINT "lesson_file_part_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "lesson_file"("id") ON DELETE CASCADE ON UPDATE CASCADE;
