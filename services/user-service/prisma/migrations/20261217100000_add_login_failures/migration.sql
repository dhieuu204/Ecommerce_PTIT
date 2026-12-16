-- BM-02: đếm đăng nhập sai theo cặp tài khoản + IP. Chỉ thêm bảng mới, cột cũ của users giữ lại để pod bản cũ vẫn chạy trong lúc thay.
-- CreateTable
CREATE TABLE "login_failures" (
    "user_id" UUID NOT NULL,
    "ip" VARCHAR(45) NOT NULL,
    "fails" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "login_failures_pkey" PRIMARY KEY ("user_id","ip")
);

-- AddForeignKey
ALTER TABLE "login_failures" ADD CONSTRAINT "login_failures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
