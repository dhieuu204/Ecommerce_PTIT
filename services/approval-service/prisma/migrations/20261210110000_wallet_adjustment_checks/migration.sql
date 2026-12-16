-- Giữ ràng buộc tiền của đề nghị điều chỉnh sau khi tách khỏi disputes: trước đây "disputes_amounts_valid"
-- chặn số hoàn thêm âm cho cả hai loại hồ sơ; bảng wallet_adjustments cần ràng buộc riêng.
-- seller_change được âm (trừ ví shop) nên không ràng buộc dấu.
ALTER TABLE "wallet_adjustments" ADD CONSTRAINT "wallet_adjustments_buyer_refund_check" CHECK ("buyer_refund" >= 0);
