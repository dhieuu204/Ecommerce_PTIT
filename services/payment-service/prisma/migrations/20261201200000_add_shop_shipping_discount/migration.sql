-- SHP-10: phần phí ship shop chịu của đơn con, trừ vào tiền seller nhận
ALTER TABLE "seller_earnings" ADD COLUMN     "shop_shipping_discount" INTEGER NOT NULL DEFAULT 0;
