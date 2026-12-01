-- MOD-03, ADM-07, FLS-05, MSG-03: gỡ đánh giá, danh sách lý do, gỡ hàng Flash Sale, thông báo gửi nhóm.
-- returns.reason đổi từ kiểu liệt kê sang chữ, giữ nguyên dữ liệu; phiếu cũ được điền chữ của lý do.
-- CreateEnum
CREATE TYPE "AnnouncementAudience" AS ENUM ('ALL', 'BUYERS', 'SELLERS', 'AFFILIATES');

-- AlterTable
ALTER TABLE "flash_sale_items" ADD COLUMN     "removed_at" TIMESTAMPTZ(3),
ADD COLUMN     "removed_reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "announcement_id" UUID;

-- AlterTable
ALTER TABLE "returns" ALTER COLUMN "reason" TYPE VARCHAR(30) USING "reason"::text;
ALTER TABLE "returns" ADD COLUMN     "reason_label" VARCHAR(100);
UPDATE "returns" SET "reason_label" = CASE "reason"
  WHEN 'DEFECTIVE' THEN 'Hàng lỗi, không hoạt động'
  WHEN 'DAMAGED' THEN 'Hàng bị hư hỏng, bể vỡ'
  WHEN 'WRONG_ITEM' THEN 'Giao sai mẫu, màu, size'
  WHEN 'MISSING' THEN 'Thiếu hàng, thiếu phụ kiện'
  WHEN 'NOT_AS_DESCRIBED' THEN 'Không đúng mô tả'
  WHEN 'COUNTERFEIT' THEN 'Hàng giả, hàng nhái'
  ELSE "reason" END;
ALTER TABLE "returns" ALTER COLUMN "reason_label" SET NOT NULL;

-- DropEnum
DROP TYPE "ReturnReason";

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "moderated_at" TIMESTAMPTZ(3),
ADD COLUMN     "removed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "removed_reason" VARCHAR(500);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "audience" "AnnouncementAudience" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "link" VARCHAR(255),
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "recalled_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_by_name" VARCHAR(100) NOT NULL,
    "request_key" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "announcements_request_key_key" ON "announcements"("request_key");

-- CreateIndex
CREATE INDEX "announcements_created_at_idx" ON "announcements"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_announcement_id_user_id_key" ON "notifications"("announcement_id", "user_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
