-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "acceptedVariants" JSONB;

-- AlterTable
ALTER TABLE "Section" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "groupId" TEXT,
ADD COLUMN     "partLabel" TEXT;

-- CreateIndex
CREATE INDEX "Submission_groupId_idx" ON "Submission"("groupId");
