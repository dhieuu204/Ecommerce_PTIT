-- VCH-04: phần giảm phí vận chuyển của đơn con (sàn chịu, không trừ tiền seller)
-- AlterTable
ALTER TABLE "seller_earnings" ADD COLUMN     "shipping_discount" INTEGER NOT NULL DEFAULT 0;

