-- Dọn database (10/12/2026): đổi tên enum và cột JSON cho rõ nghĩa, bỏ cột dư thừa, thêm khóa ngoại còn thiếu.
-- Viết tay: đổi tên dùng RENAME để giữ dữ liệu (Prisma tự sinh sẽ xóa cột rồi tạo lại). Chạy trong một giao dịch.
BEGIN;

-- 1. Hai enum trùng tên với enum khác nghĩa ở payment-service và approval-service
ALTER TYPE "RefundStatus" RENAME TO "RefundProgress";
ALTER TYPE "OrderCheckStatus" RENAME TO "OrderCheckResult";

-- 2. Cột JSON của phiên xem trước: lựa chọn của người mua và bản xem trước
ALTER TABLE "checkouts" RENAME COLUMN "input" TO "selection";
ALTER TABLE "checkouts" RENAME COLUMN "data" TO "preview";

-- 3. Cột dư thừa
-- Tiền hàng, phí ship, các khoản giảm của đơn tổng = tổng các đơn con
ALTER TABLE "orders"
  DROP COLUMN "subtotal",
  DROP COLUMN "shipping_fee",
  DROP COLUMN "platform_discount",
  DROP COLUMN "shipping_discount";
-- Đã dùng lượt xin hủy = có cancel_requested_at; tiền thu hộ = total nếu đơn COD
ALTER TABLE "shop_orders"
  DROP COLUMN "cancel_request_used",
  DROP COLUMN "cod_amount";
-- Phân loại đã mua lấy từ dòng hàng được đánh giá
ALTER TABLE "reviews" DROP COLUMN "variant_name";

-- 4. Khóa ngoại tới bảng cùng database
ALTER TABLE "flash_sale_items" ADD CONSTRAINT "flash_sale_items_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_platform_voucher_id_fkey" FOREIGN KEY ("platform_voucher_id") REFERENCES "vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_shipping_voucher_id_fkey" FOREIGN KEY ("shipping_voucher_id") REFERENCES "vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_shop_voucher_id_fkey" FOREIGN KEY ("shop_voucher_id") REFERENCES "vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_affiliate_click_id_fkey" FOREIGN KEY ("affiliate_click_id") REFERENCES "affiliate_clicks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "returns" ADD CONSTRAINT "returns_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_shop_order_id_fkey" FOREIGN KEY ("shop_order_id") REFERENCES "shop_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "affiliate_clicks" ADD CONSTRAINT "affiliate_clicks_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "affiliate_clicks" ADD CONSTRAINT "affiliate_clicks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
