-- Dọn database (10/12/2026): bỏ các cột đếm của lần đối soát COD. Số dòng theo kết quả và tổng tiền COD
-- của file đều đếm được từ cod_reconciliation_items (mỗi dòng của file là một dòng đối soát, ghi cùng giao dịch).
ALTER TABLE "cod_reconciliations"
  DROP COLUMN "total_rows",
  DROP COLUMN "matched",
  DROP COLUMN "mismatched",
  DROP COLUMN "duplicated",
  DROP COLUMN "not_found",
  DROP COLUMN "not_delivered",
  DROP COLUMN "total_cod";
