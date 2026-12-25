-- Phone notifications for messages: each person can turn them off, and only app versions that show them get them.
ALTER TABLE "user" ADD COLUMN "pushMessages" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "push_device" ADD COLUMN "messages" BOOLEAN NOT NULL DEFAULT false;
