-- DD-05: dữ liệu cũ còn chữ tiếng Anh "Buyer", "seller" hiện ra giao diện. Chỉ đổi chữ, không đổi cấu trúc bảng.
-- Chạy lại không đổi gì thêm (chỉ sửa dòng còn chữ cũ). Cột dài tối đa 500 ký tự: chữ mới dài hơn 4 ký tự nên cắt.

-- Lý do hủy khi shop đồng ý yêu cầu hủy của người mua
UPDATE "shop_orders"
SET "cancel_reason" = left(replace("cancel_reason", 'Buyer xin hủy', 'Người mua xin hủy'), 500)
WHERE "cancel_reason" LIKE 'Buyer xin hủy%';

UPDATE "order_history"
SET "note" = left(replace("note", 'Buyer xin hủy', 'Người mua xin hủy'), 500)
WHERE "note" LIKE 'Buyer xin hủy%';

-- Thông báo "Đơn ... đã bị hủy. Lý do: Buyer xin hủy: ..."
UPDATE "notifications"
SET "content" = left(replace("content", 'Lý do: Buyer xin hủy', 'Lý do: Người mua xin hủy'), 500)
WHERE "content" LIKE '%Lý do: Buyer xin hủy%';

-- Lịch sử yêu cầu trả hàng (JSON) khi admin xác nhận kiện trả thất lạc
UPDATE "returns"
SET "history" = replace("history"::text, 'Sàn chịu, seller không bị trừ tiền', 'Sàn chịu, người bán không bị trừ tiền')::jsonb
WHERE "history"::text LIKE '%Sàn chịu, seller không bị trừ tiền%';
