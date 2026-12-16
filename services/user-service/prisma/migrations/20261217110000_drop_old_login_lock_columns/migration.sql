-- BM-02: khóa đăng nhập đã chuyển sang bảng login_failures (theo tài khoản + IP); bỏ 2 cột cũ không còn dùng.
-- AlterTable
ALTER TABLE "users" DROP COLUMN "failed_logins",
DROP COLUMN "login_locked_until";
