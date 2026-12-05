-- Tài liệu 26: người dùng tự tắt email thông báo theo nhóm. Chỉ thêm kiểu và cột mới, mặc định nhận đủ.
-- CreateEnum
CREATE TYPE "NotificationGroup" AS ENUM ('BUYER', 'SELLER', 'AFFILIATE', 'ADMIN');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "muted_email_groups" "NotificationGroup"[] DEFAULT ARRAY[]::"NotificationGroup"[];
