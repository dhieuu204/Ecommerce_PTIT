-- CreateEnum
CREATE TYPE "NotificationArea" AS ENUM ('BUYER', 'SELLER', 'AFFILIATE');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "area" "NotificationArea" NOT NULL DEFAULT 'BUYER';

-- CreateIndex
CREATE INDEX "notifications_user_id_area_created_at_idx" ON "notifications"("user_id", "area", "created_at");

-- Gán khu cho thông báo đã có (tài liệu 28): theo nhóm nhận của thông báo gửi nhóm, còn lại theo trang mở khi bấm.
-- Kết quả duyệt hồ sơ mở shop / CTV ở khu mua hàng vì lúc đó người dùng chưa vào được khu kia.
UPDATE "notifications" n SET "area" = CASE a."audience"
    WHEN 'SELLERS' THEN 'SELLER'::"NotificationArea"
    WHEN 'AFFILIATES' THEN 'AFFILIATE'::"NotificationArea"
    ELSE 'BUYER'::"NotificationArea" END
  FROM "announcements" a
  WHERE n."announcement_id" = a."id";

UPDATE "notifications" SET "area" = 'SELLER'
  WHERE "announcement_id" IS NULL AND "link" LIKE '/kenh-nguoi-ban%'
    AND NOT ("type" = 'SHOP_APPROVED' AND "title" = 'Shop đã được duyệt');

UPDATE "notifications" SET "area" = 'AFFILIATE'
  WHERE "announcement_id" IS NULL AND "link" LIKE '/cong-tac-vien%'
    AND "type" NOT IN ('AFFILIATE_APPROVED', 'AFFILIATE_REJECTED');
