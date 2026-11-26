-- VCH-04: voucher miễn phí vận chuyển của sàn (sàn chịu)
-- AlterEnum
ALTER TYPE "DiscountType" ADD VALUE 'SHIPPING';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "shipping_discount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shipping_voucher_code" VARCHAR(20),
ADD COLUMN     "shipping_voucher_id" UUID;

-- AlterTable
ALTER TABLE "shop_orders" ADD COLUMN     "shipping_discount" INTEGER NOT NULL DEFAULT 0;

