-- A private link students use to register for one class. Empty means the class has no link.
ALTER TABLE "course_class" ADD COLUMN "joinCode" TEXT;
CREATE UNIQUE INDEX "course_class_joinCode_key" ON "course_class"("joinCode");

-- When academic leadership or an administrator last looked at a published lesson.
ALTER TABLE "lesson" ADD COLUMN "checkedAt" TIMESTAMP(3);

-- Lessons published until now were all reviewed before publishing.
UPDATE "lesson" SET "checkedAt" = COALESCE("publishedAt", CURRENT_TIMESTAMP) WHERE "status" = 'PUBLISHED';

-- Lessons no longer wait for approval: those waiting now are published, and appear under New lessons to be checked.
UPDATE "lesson" SET "status" = 'PUBLISHED', "publishedAt" = COALESCE("publishedAt", CURRENT_TIMESTAMP) WHERE "status" = 'IN_REVIEW';
UPDATE "approval_request" SET "status" = 'CANCELLED', "decisionNote" = 'Lessons no longer need approval. These were published.' WHERE "type" = 'COURSE_PUBLISH' AND "status" = 'PENDING';
