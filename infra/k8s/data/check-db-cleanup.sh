#!/usr/bin/env bash
# Kiểm dữ liệu trên cụm TRƯỚC khi lên bản có đợt dọn database 10/12/2026 (3 migration 20261210100000_*).
# Chỉ đọc (SELECT), không sửa gì. Chạy ở Cloud Shell trong thư mục repo:
#   bash infra/k8s/data/check-db-cleanup.sh
# Kết quả "LỖI" = migration sẽ không chạy được với dữ liệu hiện tại (pod mới không lên), phải xử lý trước.
# Kết quả "LƯU Ý" = migration vẫn chạy, nhưng số hiển thị sau khi lên bản có thể khác số đang lưu.
set -uo pipefail

NS=san
k() { kubectl -n "$NS" "$@"; }
primary() { k get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o jsonpath='{.items[0].metadata.name}'; }

P=$(primary)
if [ -z "$P" ]; then
  echo "Không tìm thấy bản chính của PostgreSQL (cnpg cluster pg) trong namespace $NS."
  exit 2
fi
echo "Bản chính PostgreSQL: $P"

sql() { k exec -i "$P" -c postgres -- psql -X -At -U postgres -d "$1" -c "$2"; }

failed=0
check() { # check <mức: LOI|LUU_Y> <database> <mô tả> <câu đếm>
  local level=$1 db=$2 label=$3 q=$4 n
  if ! n=$(sql "$db" "$q" 2>&1); then
    echo "  LỖI    $db: $label: không chạy được câu kiểm ($n)"
    failed=1
    return
  fi
  if [ "$n" = 0 ]; then
    echo "  ổn     $db: $label"
  elif [ "$level" = LOI ]; then
    echo "  LỖI    $db: $label: $n dòng"
    failed=1
  else
    echo "  LƯU Ý  $db: $label: $n dòng"
  fi
}

applied() { # đã chạy migration này chưa (1/0)
  sql "$1" "SELECT count(*) FROM _prisma_migrations WHERE migration_name = '$2' AND finished_at IS NOT NULL"
}

echo
echo "market_db (marketplace-service)"
if [ "$(applied market_db 20261210100000_tidy_columns_and_foreign_keys)" = 1 ]; then
  echo "  đã lên bản mới, bỏ qua"
else
  # Khóa ngoại mới: dòng trỏ tới bảng không có sẽ làm migration lỗi
  check LOI market_db "flash_sale_items.shop_id không có shop" \
    "SELECT count(*) FROM flash_sale_items f WHERE NOT EXISTS (SELECT 1 FROM shops s WHERE s.id = f.shop_id)"
  check LOI market_db "orders.platform_voucher_id không có voucher" \
    "SELECT count(*) FROM orders o WHERE platform_voucher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id = o.platform_voucher_id)"
  check LOI market_db "orders.shipping_voucher_id không có voucher" \
    "SELECT count(*) FROM orders o WHERE shipping_voucher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id = o.shipping_voucher_id)"
  check LOI market_db "shop_orders.shop_voucher_id không có voucher" \
    "SELECT count(*) FROM shop_orders o WHERE shop_voucher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id = o.shop_voucher_id)"
  check LOI market_db "shop_orders.affiliate_click_id không có lượt bấm" \
    "SELECT count(*) FROM shop_orders o WHERE affiliate_click_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM affiliate_clicks c WHERE c.id = o.affiliate_click_id)"
  check LOI market_db "order_items.product_id không có sản phẩm" \
    "SELECT count(*) FROM order_items i WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.id = i.product_id)"
  check LOI market_db "returns.order_id không có đơn" \
    "SELECT count(*) FROM returns r WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = r.order_id)"
  check LOI market_db "returns.shop_id không có shop" \
    "SELECT count(*) FROM returns r WHERE NOT EXISTS (SELECT 1 FROM shops s WHERE s.id = r.shop_id)"
  check LOI market_db "reviews.shop_order_id không có đơn con" \
    "SELECT count(*) FROM reviews r WHERE NOT EXISTS (SELECT 1 FROM shop_orders s WHERE s.id = r.shop_order_id)"
  check LOI market_db "affiliate_clicks.shop_id không có shop" \
    "SELECT count(*) FROM affiliate_clicks c WHERE NOT EXISTS (SELECT 1 FROM shops s WHERE s.id = c.shop_id)"
  check LOI market_db "affiliate_clicks.product_id không có sản phẩm" \
    "SELECT count(*) FROM affiliate_clicks c WHERE product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM products p WHERE p.id = c.product_id)"
  # Cột bỏ đi được tính lại: lệch thì số hiển thị sau khi lên bản khác số đang lưu
  check LUU_Y market_db "orders: tổng tiền hàng/phí ship/giảm giá khác tổng các đơn con" \
    "SELECT count(*) FROM orders o JOIN (SELECT order_id, sum(subtotal) s, sum(shipping_fee) f, sum(platform_discount) pd, sum(shipping_discount) sd FROM shop_orders GROUP BY order_id) x ON x.order_id = o.id WHERE o.subtotal <> x.s OR o.shipping_fee <> x.f OR o.platform_discount <> x.pd OR o.shipping_discount <> x.sd"
  check LUU_Y market_db "shop_orders.cod_amount khác total của đơn COD" \
    "SELECT count(*) FROM shop_orders so JOIN orders o ON o.id = so.order_id WHERE so.cod_amount <> CASE WHEN o.payment_method = 'COD' THEN so.total ELSE 0 END"
  check LUU_Y market_db "shop_orders.cancel_request_used khác cancel_requested_at" \
    "SELECT count(*) FROM shop_orders WHERE cancel_request_used <> (cancel_requested_at IS NOT NULL)"
  check LUU_Y market_db "reviews.variant_name khác dòng hàng" \
    "SELECT count(*) FROM reviews r JOIN order_items i ON i.id = r.order_item_id WHERE r.variant_name <> i.variant_name"
fi

echo
echo "approval_db (approval-service)"
if [ "$(applied approval_db 20261210100000_split_wallet_adjustments)" = 1 ]; then
  echo "  đã lên bản mới, bỏ qua"
else
  # Cột chuyển sang NOT NULL và dữ liệu chuyển sang bảng/cột mới
  check LOI approval_db "tranh chấp trả hàng thiếu cột bắt buộc" \
    "SELECT count(*) FROM disputes WHERE type = 'RETURN' AND (return_id IS NULL OR return_code IS NULL OR stage IS NULL OR data IS NULL OR max_refund IS NULL OR deadline IS NULL)"
  check LOI approval_db "tranh chấp trả hàng có trạng thái/quyết định của đề nghị điều chỉnh" \
    "SELECT count(*) FROM disputes WHERE type = 'RETURN' AND (status::text NOT IN ('PENDING', 'RESOLVED') OR coalesce(decision::text, 'REJECT') NOT IN ('ACCEPT_RETURN', 'REFUND', 'REJECT'))"
  check LOI approval_db "đề nghị điều chỉnh thiếu người lập hoặc mã chống gửi lặp" \
    "SELECT count(*) FROM disputes WHERE type = 'ADJUSTMENT' AND (created_by IS NULL OR request_key IS NULL)"
  check LOI approval_db "đề nghị điều chỉnh có trạng thái không hợp lệ" \
    "SELECT count(*) FROM disputes WHERE type = 'ADJUSTMENT' AND status::text NOT IN ('PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'FAILED')"
  check LOI approval_db "hồ sơ rút tiền thiếu thông tin tài khoản hoặc số dư" \
    "SELECT count(*) FROM withdrawal_approvals WHERE bank_account->>'bankName' IS NULL OR bank_account->>'accountNumberMasked' IS NULL OR bank_account->>'accountName' IS NULL OR (wallet->>'pending') IS NULL OR (wallet->>'available') IS NULL OR (wallet->>'locked') IS NULL"
  echo "  số đề nghị điều chỉnh sẽ chuyển sang wallet_adjustments: $(sql approval_db "SELECT count(*) FROM disputes WHERE type = 'ADJUSTMENT'")"
fi

echo
echo "payment_db (payment-service)"
if [ "$(applied payment_db 20261210100000_drop_reconciliation_counters)" = 1 ]; then
  echo "  đã lên bản mới, bỏ qua"
else
  check LUU_Y payment_db "lần đối soát có số dòng khác số dòng đối soát lưu" \
    "SELECT count(*) FROM cod_reconciliations r WHERE r.total_rows <> (SELECT count(*) FROM cod_reconciliation_items i WHERE i.reconciliation_id = r.id)"
fi

echo
if [ "$failed" = 0 ]; then
  echo "KẾT QUẢ: không có LỖI, lên bản mới được."
else
  echo "KẾT QUẢ: có LỖI, chưa lên bản mới. Gửi lại toàn bộ kết quả này để xử lý."
fi
exit "$failed"
