-- MOD-03, ADM-07: quyết định gỡ/khôi phục đánh giá; chữ của lý do báo cáo lúc gửi. Chỉ thêm giá trị và cột.
-- AlterEnum
ALTER TYPE "ViolationTarget" ADD VALUE 'REVIEW';

-- AlterTable
ALTER TABLE "violations" ADD COLUMN     "report_reason_label" VARCHAR(100);
UPDATE "violations" SET "report_reason_label" = CASE "report_reason"
  WHEN 'COUNTERFEIT' THEN 'Hàng giả, hàng nhái'
  WHEN 'PROHIBITED' THEN 'Hàng cấm'
  WHEN 'SCAM' THEN 'Lừa đảo'
  WHEN 'WRONG_INFO' THEN 'Thông tin sai sự thật'
  WHEN 'OFFENSIVE' THEN 'Nội dung phản cảm'
  ELSE 'Lý do khác' END
WHERE "report_reason" IS NOT NULL;
