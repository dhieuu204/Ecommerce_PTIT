# Quyết định: kiểm tra đơn theo rủi ro thay cho ngưỡng cố định

Chủ đồ án chốt ngày 06/12/2026 qua bảng câu hỏi. Luật cũ (`02-quyet-dinh-da-chot.md`, FLOW-03 số 2) giữ mọi đơn tổng từ 10 triệu hoặc COD từ 3 triệu chờ admin duyệt; sàn bán đồ điện tử nên gần như đơn điện thoại nào cũng bị giữ, người mua chờ và admin phải duyệt tay rất nhiều. Luật mới chỉ giữ đơn có rủi ro thật: COD giá trị lớn của người mua có dấu hiệu bỏ đơn.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Đơn trả trước VNPay | **Không giữ** dù lớn: tiền đã về sàn, không có rủi ro bỏ đơn. |
| 2 | Ngưỡng COD | **Từ 50.000.000đ** mới xét rủi ro (cấu hình `review_cod_threshold`, admin sửa ở Cấu hình). |
| 3 | Dấu hiệu rủi ro | Giữ khi chạm **ít nhất một**: chưa từng nhận hàng thành công; đã bỏ đơn COD (giao thất bại) trong 90 ngày (`review_cod_failed_days`); đang có từ 2 đơn COD khác chưa giao xong (`review_open_cod_limit`). Đơn COD từ ngưỡng không có dấu hiệu nào thì tự qua. |
| 4 | Dấu hiệu "tài khoản mới tạo" | **Bỏ**: ngày tạo tài khoản nằm ở user-service, không đáng thêm gọi chéo hay đổi vé đăng nhập chỉ cho dấu hiệu này. |
| 5 | Báo admin | Thư "Đơn COD … có dấu hiệu rủi ro, cần duyệt" (tài liệu 26) nêu từng dấu hiệu kèm việc cần kiểm: gọi xác nhận số điện thoại và địa chỉ; xem lịch sử bỏ đơn, cân nhắc đề nghị trả trước; kiểm đặt trùng hoặc đặt hộ. Trang Kiểm tra đơn hiện cùng danh sách. |
| 6 | Dữ liệu demo | `buyer@example.com` có sẵn 3 đơn COD đã giao (cách đây 90–140 ngày) nên đơn COD lớn tự qua; tài khoản `khachmoi@example.com` (Phạm Thu Trang) cố ý không có lịch sử, đơn COD từ 50 triệu bị giữ, để trình diễn. |

## 2. Cách làm

- **Dữ liệu:** marketplace sở hữu đơn hàng nên tính lịch sử người mua lúc đặt đơn COD (`buyerHistory` trong `order.placed`): số đơn đã giao thành công, các lần bỏ đơn COD trong 365 ngày (lúc đơn chuyển sang giao thất bại, theo lịch sử trạng thái), số đơn COD khác đang mở. Đơn trả trước không tính (không tốn truy vấn trong lúc thử tải Flash Sale). Không thêm bảng.
- **Luật:** approval-service (`evaluateRules`) lọc lần bỏ đơn theo số ngày cấu hình rồi quyết; hồ sơ lưu `rulesHit` gồm luật COD và các dấu hiệu. Tin `order.placed` cũ không có lịch sử thì coi như không có dấu hiệu.
- **Cấu hình:** bỏ `review_total_threshold`; mặc định `review_cod_threshold` đổi từ 3 triệu sang 50 triệu (chỉ có hiệu lực khi admin chưa từng lưu giá trị khác ở trang Cấu hình); thêm `review_cod_failed_days` (90), `review_open_cod_limit` (2).
- Hồ sơ cũ có luật `TOTAL` vẫn hiện đúng ở trang Kiểm tra đơn.
