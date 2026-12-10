-- Dọn database (10/12/2026): tách đề nghị điều chỉnh ví khỏi bảng disputes (bảng wallet_adjustments), đổi cột
-- JSON tài khoản ngân hàng và số dư ví thành cột thường, đổi tên cột JSON chung chung. Viết tay để chuyển dữ liệu;
-- cả migration chạy trong một giao dịch: lỗi ở bất kỳ bước nào thì không thay đổi gì.
BEGIN;

-- 1. Bảng đề nghị điều chỉnh ví
CREATE TYPE "AdjustmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED');

CREATE TABLE "wallet_adjustments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "order_code" VARCHAR(20) NOT NULL,
    "shop_order_id" UUID NOT NULL,
    "shop_order_code" VARCHAR(24) NOT NULL,
    "shop_id" UUID NOT NULL,
    "shop_name" VARCHAR(100) NOT NULL,
    "owner_id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "buyer_name" VARCHAR(100) NOT NULL,
    "seller_change" INTEGER NOT NULL,
    "buyer_refund" INTEGER NOT NULL,
    "bank_name" VARCHAR(100),
    "bank_account_number" VARCHAR(30),
    "bank_account_name" VARCHAR(100),
    "reason" VARCHAR(500) NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "decision_note" VARCHAR(500),
    "created_by" UUID NOT NULL,
    "created_by_name" VARCHAR(100) NOT NULL,
    "request_key" VARCHAR(64) NOT NULL,
    "decided_by" UUID,
    "decided_by_name" VARCHAR(100),
    "decided_at" TIMESTAMPTZ(3),
    "execution_note" VARCHAR(500),
    "executed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_adjustments_pkey" PRIMARY KEY ("id")
);

-- 2. Chép các đề nghị đang có sang bảng mới, giữ nguyên id (payment-service lưu adjustment_id)
INSERT INTO "wallet_adjustments" (
    "id", "order_id", "order_code", "shop_order_id", "shop_order_code", "shop_id", "shop_name",
    "owner_id", "buyer_id", "buyer_name", "seller_change", "buyer_refund",
    "bank_name", "bank_account_number", "bank_account_name", "reason", "status", "decision_note",
    "created_by", "created_by_name", "request_key", "decided_by", "decided_by_name", "decided_at",
    "execution_note", "executed_at", "created_at"
)
SELECT
    "id", "order_id", "order_code", "shop_order_id", "shop_order_code", "shop_id", "shop_name",
    "owner_id", "buyer_id", "buyer_name", COALESCE("seller_change", 0), COALESCE("refund_amount", 0),
    "bank_account"->>'bankName', "bank_account"->>'accountNumber', "bank_account"->>'accountName',
    COALESCE("reason", ''), "status"::text::"AdjustmentStatus", "decision_note",
    "created_by", COALESCE("created_by_name", ''), "request_key", "decided_by", "decided_by_name", "decided_at",
    "execution_note", "executed_at", "created_at"
FROM "disputes"
WHERE "type" = 'ADJUSTMENT';

DELETE FROM "disputes" WHERE "type" = 'ADJUSTMENT';

CREATE UNIQUE INDEX "wallet_adjustments_request_key_key" ON "wallet_adjustments"("request_key");
CREATE INDEX "wallet_adjustments_status_created_at_idx" ON "wallet_adjustments"("status", "created_at");

-- 3. Bảng disputes chỉ còn tranh chấp trả hàng
ALTER TABLE "disputes" RENAME COLUMN "data" TO "return_snapshot";

DROP INDEX "disputes_request_key_key";
DROP INDEX "disputes_type_status_created_at_idx";

ALTER TABLE "disputes"
  DROP COLUMN "type",
  DROP COLUMN "seller_change",
  DROP COLUMN "bank_account",
  DROP COLUMN "reason",
  DROP COLUMN "created_by",
  DROP COLUMN "created_by_name",
  DROP COLUMN "request_key",
  DROP COLUMN "execution_note",
  DROP COLUMN "executed_at";

-- Cột luôn có giá trị với tranh chấp trả hàng (ghi đủ lúc nhận dispute.opened)
ALTER TABLE "disputes"
  ALTER COLUMN "return_id" SET NOT NULL,
  ALTER COLUMN "return_code" SET NOT NULL,
  ALTER COLUMN "stage" SET NOT NULL,
  ALTER COLUMN "return_snapshot" SET NOT NULL,
  ALTER COLUMN "max_refund" SET NOT NULL,
  ALTER COLUMN "deadline" SET NOT NULL;

CREATE INDEX "disputes_status_created_at_idx" ON "disputes"("status", "created_at");

-- Enum chỉ còn giá trị của tranh chấp (giá trị của đề nghị điều chỉnh đã sang AdjustmentStatus)
CREATE TYPE "DisputeStatus_new" AS ENUM ('PENDING', 'RESOLVED');
ALTER TABLE "disputes" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "disputes" ALTER COLUMN "status" TYPE "DisputeStatus_new" USING ("status"::text::"DisputeStatus_new");
DROP TYPE "DisputeStatus";
ALTER TYPE "DisputeStatus_new" RENAME TO "DisputeStatus";
ALTER TABLE "disputes" ALTER COLUMN "status" SET DEFAULT 'PENDING';

CREATE TYPE "DisputeDecision_new" AS ENUM ('ACCEPT_RETURN', 'REFUND', 'REJECT');
ALTER TABLE "disputes" ALTER COLUMN "decision" TYPE "DisputeDecision_new" USING ("decision"::text::"DisputeDecision_new");
DROP TYPE "DisputeDecision";
ALTER TYPE "DisputeDecision_new" RENAME TO "DisputeDecision";

DROP TYPE "DisputeType";

-- 4. Đơn nhận qua order.placed
ALTER TABLE "order_checks" RENAME COLUMN "data" TO "order_snapshot";

-- 5. Hồ sơ duyệt rút tiền: tài khoản nhận và số dư ví thành cột thường
ALTER TABLE "withdrawal_approvals"
  ADD COLUMN "bank_name" VARCHAR(100),
  ADD COLUMN "bank_account_masked" VARCHAR(30),
  ADD COLUMN "bank_account_name" VARCHAR(100),
  ADD COLUMN "wallet_pending" INTEGER,
  ADD COLUMN "wallet_available" INTEGER,
  ADD COLUMN "wallet_locked" INTEGER;

UPDATE "withdrawal_approvals" SET
  "bank_name" = "bank_account"->>'bankName',
  "bank_account_masked" = "bank_account"->>'accountNumberMasked',
  "bank_account_name" = "bank_account"->>'accountName',
  "wallet_pending" = ("wallet"->>'pending')::integer,
  "wallet_available" = ("wallet"->>'available')::integer,
  "wallet_locked" = ("wallet"->>'locked')::integer;

ALTER TABLE "withdrawal_approvals"
  ALTER COLUMN "bank_name" SET NOT NULL,
  ALTER COLUMN "bank_account_masked" SET NOT NULL,
  ALTER COLUMN "bank_account_name" SET NOT NULL,
  ALTER COLUMN "wallet_pending" SET NOT NULL,
  ALTER COLUMN "wallet_available" SET NOT NULL,
  ALTER COLUMN "wallet_locked" SET NOT NULL,
  DROP COLUMN "bank_account",
  DROP COLUMN "wallet";

COMMIT;
