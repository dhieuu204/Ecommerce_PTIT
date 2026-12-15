-- DD-05: ghi chú giao dịch ví cũ còn chữ tiếng Anh "seller" hiện ra giao diện. Chỉ đổi chữ, không đổi cấu trúc bảng.
UPDATE "wallet_transactions"
SET "note" = 'Đã chuyển khoản cho người bán'
WHERE "note" = 'Đã chuyển khoản cho seller';
