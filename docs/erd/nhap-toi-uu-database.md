# Nháp: rà soát và tối ưu database

Rà lần đầu 07/12/2026; kiểm lại từng cột với code và làm trên nhánh `chore/db-cleanup` ngày 10/12/2026.

## Kết quả

| | Trước | Sau |
| --- | --- | --- |
| Bảng | 74 | 75 (thêm `wallet_adjustments`) |
| Cột | 893 | 901 |

Migration (viết tay, mỗi file chạy trong một giao dịch):

- marketplace `20261210100000_tidy_columns_and_foreign_keys`
- payment `20261210100000_drop_reconciliation_counters`
- approval `20261210100000_split_wallet_adjustments`

API và payload sự kiện không đổi: giá trị bỏ khỏi database được tính lại khi trả ra API.

## Đã làm

1. **Thêm 11 khóa ngoại trong market_db**: flash_sale_items.shop_id; orders.platform_voucher_id, shipping_voucher_id; shop_orders.shop_voucher_id, affiliate_click_id; order_items.product_id; returns.order_id, shop_id; reviews.shop_order_id; affiliate_clicks.shop_id, product_id. Chỉ một chỗ xóa cứng bảng đích (voucher chưa bắt đầu, chưa đơn nào dùng).
2. **Bỏ 14 cột dư thừa** (đã kiểm khớp 100% trên 2.052 đơn dữ liệu dev trước khi bỏ):
   - shop_orders.cancel_request_used (= cancel_requested_at có giá trị), shop_orders.cod_amount (= total nếu COD)
   - reviews.variant_name (= order_items.variant_name)
   - orders.subtotal, shipping_fee, platform_discount, shipping_discount (= tổng các đơn con; giữ total)
   - cod_reconciliations.total_rows, matched, mismatched, duplicated, not_found, not_delivered, total_cod (đếm từ cod_reconciliation_items)
3. **Đổi tên**: checkouts.input → selection, data → preview; order_checks.data → order_snapshot; disputes.data → return_snapshot; enum marketplace RefundStatus → RefundProgress, OrderCheckStatus → OrderCheckResult (trước trùng tên với enum khác nghĩa ở service khác).
4. **Tách disputes**: đề nghị điều chỉnh ví sang bảng `wallet_adjustments` (giữ id vì payment-service lưu adjustment_id). disputes chỉ còn tranh chấp trả hàng, các cột bắt buộc NOT NULL, enum chỉ còn giá trị của tranh chấp.
5. **JSON thành cột**: withdrawal_approvals.bank_account → bank_name, bank_account_masked, bank_account_name; withdrawal_approvals.wallet → wallet_pending, wallet_available, wallet_locked; tài khoản của wallet_adjustments là 3 cột.

## Giữ lại có lý do (đã kiểm code)

| Cột | Lý do |
| --- | --- |
| voucher_usages.user_id | SQL đếm lượt dùng voucher theo từng người (voucher-wallet.service) |
| flash_sale_items.shop_id | Lọc, gom Flash Sale theo gian hàng |
| withdrawals.owner_type, owner_id | Lọc và báo cáo rút tiền theo loại ví |
| shop_orders.picked_at, delivered_at, returned_at | Thời điểm đơn con chuyển trạng thái; khác shipments khi GHN báo sau lúc đơn đã hủy |
| returns.refund_amount, seller_base; shop_orders.commission | Số tiền kiểm soát hoàn tiền, hoa hồng; đi kèm sự kiện sang payment-service |
| reviews.shop_id, buyer_id; returns.shop_id, buyer_id | Khóa chép để liệt kê theo gian hàng, người mua (có chỉ mục) |
| seller_base (tên) | Có trong payload sự kiện và cách payment-service tính tiền |
| vouchers.quantity (tên) | Có trong API và nhật ký thao tác admin |
| Các cột chụp tên, cột đếm sao, đã bán | Bản chụp lúc phát sinh; số đếm để sắp xếp nhanh |

## Không làm

- Gộp provinces/districts/wards, banners vào page_sections, product_images thành JSON, gộp 3 bảng duyệt: mỗi cách đều đổi lấy cột null, mất khóa ngoại hoặc mất cấu trúc.
- Tách violations thành reports và violations: là đổi nghiệp vụ, không chỉ đổi bảng.
- returns.history (JSON) thành bảng riêng: chỉ để hiển thị, không truy vấn theo từng bước.

## Trước khi lên cụm demo

Chạy kiểm tra dữ liệu mồ côi và cột tính lại trên database của cụm (câu SQL như đã chạy với dữ liệu dev) trước khi đổi tag image; migration chạy trong giao dịch nên nếu dữ liệu không thỏa thì không thay đổi gì nhưng pod sẽ không khởi động được.
