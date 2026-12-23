-- Faults the platform meets, one row for each kind. No names, messages or other personal details.
CREATE TABLE "app_error" (
  "id" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "place" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 1,
  "notifiedAt" TIMESTAMP(3),
  "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_error_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "app_error_lastAt_idx" ON "app_error"("lastAt");
