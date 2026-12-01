-- ACC-06, VCH-05, ORD-07: ảnh người mua trong đánh giá/chat, kho voucher, lời nhắn cho shop. Chỉ thêm bảng và cột.
-- AlterTable
ALTER TABLE "shop_orders" ADD COLUMN     "buyer_note" VARCHAR(200);

-- CreateTable
CREATE TABLE "saved_vouchers" (
    "user_id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_vouchers_pkey" PRIMARY KEY ("user_id","voucher_id")
);

-- CreateTable
CREATE TABLE "buyer_profiles" (
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "avatar_url" VARCHAR(500),
    "version" BIGINT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "buyer_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "saved_vouchers_user_id_created_at_idx" ON "saved_vouchers"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "saved_vouchers" ADD CONSTRAINT "saved_vouchers_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "vouchers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
