-- Tài liệu 26: shop tự đặt ngưỡng báo sắp hết hàng. Chỉ thêm cột, mặc định tắt.
-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "low_stock_threshold" INTEGER;
