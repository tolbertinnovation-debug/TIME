-- AlterTable
ALTER TABLE "course" ADD COLUMN     "lecturer" TEXT;

-- AlterTable
ALTER TABLE "program" ADD COLUMN     "learn" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "page" TEXT,
ADD COLUMN     "short" TEXT,
ADD COLUMN     "summary" TEXT;

