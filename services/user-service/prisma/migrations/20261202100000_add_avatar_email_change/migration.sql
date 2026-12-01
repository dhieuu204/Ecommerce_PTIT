-- ACC-06, ACC-07: ảnh đại diện, đổi email (xác minh cả email cũ và mới). Chỉ thêm cột và giá trị mới.
-- AlterEnum
ALTER TYPE "CodePurpose" ADD VALUE 'CHANGE_EMAIL_OLD';
ALTER TYPE "CodePurpose" ADD VALUE 'CHANGE_EMAIL_NEW';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_url" VARCHAR(500),
ADD COLUMN     "pending_email" VARCHAR(254);
