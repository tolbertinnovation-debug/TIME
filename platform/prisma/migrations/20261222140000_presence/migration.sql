-- When each person was last using the platform, and whether they let others see it.
ALTER TABLE "user" ADD COLUMN "lastSeenAt" TIMESTAMP(3);
ALTER TABLE "user" ADD COLUMN "showActive" BOOLEAN NOT NULL DEFAULT true;
