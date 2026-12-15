# Quyết định: bộ thông báo đầy đủ cho người mua, chủ shop, cộng tác viên và admin

Chủ đồ án chốt ngày 06/12/2026 qua bảng câu hỏi, sau khi thấy đơn COD 35 triệu nằm chờ admin duyệt mà không ai được báo, và sàn chưa có app hay bot báo về điện thoại. Bổ sung cho tài liệu P6 (`13-quyet-dinh-p6.md`, MSG-02); bảng loại thông báo ở đó vẫn là bảng gốc, tài liệu này ghi phần thêm.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Phạm vi | **Đủ bảng ở mục 2** cho cả 4 vai, kể cả "sản phẩm sắp hết hàng" (shop tự đặt ngưỡng). |
| 2 | Email cho admin | **Mỗi việc một thư**, gửi ngay. Không gộp. |
| 3 | Người dùng tự tắt email | **Có, tắt theo nhóm**: đơn mua, bán hàng, cộng tác viên, quản trị. Thư bảo mật (mã xác minh, đặt lại mật khẩu, đổi email) luôn gửi. Theo nguyên tắc tài liệu 18 (người dùng tự quyết). |

## 2. Thông báo mới

Ký hiệu: **App** là thông báo trong app (chuông, trang Thông báo); **✉** là gửi thêm email.

### Người mua (nhóm email "Đơn mua")

| Loại | Lúc nào | Kênh |
| --- | --- | --- |
| `ORDER_PLACED` | Đặt hàng (một thư cho cả đơn tổng: mã đơn, tổng tiền, cách thanh toán). Đơn COD: "Đặt hàng thành công"; đơn VNPay chưa trả: "Đơn ... đang chờ thanh toán" (15/12/2026), trả xong có `PAYMENT_SUCCEEDED` | App ✉ |
| `PAYMENT_SUCCEEDED` | Thanh toán VNPay thành công (biên nhận) | App ✉ |
| `ORDER_UNDER_REVIEW` | Đơn bị giữ để sàn kiểm tra thêm (đơn lớn), kèm hạn | App |
| `REVIEW_REPLIED` | Shop trả lời đánh giá của bạn | App |

### Chủ shop (nhóm "Bán hàng")

| Loại | Lúc nào | Kênh |
| --- | --- | --- |
| `SHOP_DISPUTE_OPENED` | Người mua khiếu nại yêu cầu trả hàng lên sàn; shop nộp bằng chứng trong hạn | App ✉ |
| `SHOP_DELIVERY_FAILED` | GHN giao thất bại, hàng đang hoàn về shop | App |
| `SHOP_EARNING_RELEASED` | Tiền đơn hàng chuyển từ "đang giữ" sang số dư khả dụng | App |
| `SHOP_WALLET_ADJUSTED` | Admin điều chỉnh ví (cộng hoặc trừ), kèm lý do | App ✉ |
| `SHOP_LOW_STOCK` | Một phân loại còn hàng xuống tới ngưỡng shop đặt (chỉ báo lúc vừa chạm ngưỡng, không báo lại tới khi nhập thêm hàng vượt ngưỡng) | App |

### Cộng tác viên (nhóm "Cộng tác viên")

| Loại | Lúc nào | Kênh |
| --- | --- | --- |
| `AFFILIATE_COMMISSION_RELEASED` | Hoa hồng của một đơn vào số dư khả dụng | App |
| `AFFILIATE_COMMISSION_REVERSED` | Hoa hồng bị hủy hoặc giảm (đơn hủy, trả hàng) | App |

### Admin (nhóm "Quản trị", chỉ email)

Admin đã có số việc chờ ở trang tổng quan quản trị nên không thêm thông báo trong app; chỉ gửi email cho **mọi admin đang hoạt động có bộ quyền tương ứng**.

| Bộ quyền | Việc | Nguồn | Mở trang |
| --- | --- | --- | --- |
| FINANCE | Đơn lớn cần duyệt tay | approval-service | `/quan-tri/duyet-don/<id>` |
| FINANCE | Yêu cầu rút tiền mới (shop, cộng tác viên) | approval-service | `/quan-tri/rut-tien` |
| FINANCE | Hoàn tiền tự động không được, cần hoàn tay | payment-service | `/quan-tri/hoan-tien` |
| MODERATION | Hồ sơ mở shop hoặc đổi thông tin shop mới | approval-service | `/quan-tri/duyet-shop/<id>` |
| MODERATION | Đăng ký cộng tác viên mới | approval-service | `/quan-tri/duyet-ctv/<id>` |
| MODERATION | Hồ sơ vi phạm mới từ báo cáo của người dùng | approval-service | `/quan-tri/bao-cao-vi-pham/<id>` |
| MODERATION | Shop đề xuất thương hiệu mới | marketplace-service | `/quan-tri/thuong-hieu` |
| SUPPORT, FINANCE | Tranh chấp mới | approval-service | `/quan-tri/tranh-chap/<id>` |
| SUPPORT | Sự cố giao hàng (GHN báo mất, hỏng) | marketplace-service | `/quan-tri/don-hang/<id>` |
| SYSTEM | Sự kiện rơi vào hàng lỗi `.dlq` (đã thử 3 lần vẫn lỗi) | cả 4 service (gói chung) | `/quan-tri/suc-khoe-he-thong` |

## 3. Cách làm

1. **Thông báo của người mua, shop, cộng tác viên** vẫn do marketplace-service tạo (`NotificationsService.notify`, cùng giao dịch với thay đổi nghiệp vụ, phát `notification.created`). Mỗi loại có thêm **nhóm email**; `notification.created` mang thêm trường `group` để user-service biết người nhận có tắt nhóm đó không. Loại dùng chung cho cả shop và cộng tác viên (rút tiền) thì nhóm theo chủ ví.
2. **Việc chờ admin:** service sinh ra việc phát sự kiện mới `admin_alert.created` (bộ quyền, tiêu đề, nội dung, đường dẫn) trong cùng giao dịch tạo hồ sơ. user-service (giữ bộ quyền và hộp thư gửi) nhận, tìm admin đang hoạt động có ít nhất một bộ quyền trong danh sách, chưa tắt nhóm "Quản trị", gửi mỗi người một thư. Gửi lỗi thì ném lỗi để sự kiện được thử lại; inbox chống gửi trùng.
3. **Hàng lỗi `.dlq`:** gói chung `nest-common` (`EventBus`) phát `admin_alert.created` cho SYSTEM khi chuyển một tin vào `.dlq`. Không báo khi chính tin `admin_alert.created` hoặc `notification.created` rơi vào `.dlq` (tránh vòng lặp khi hộp thư gửi hỏng). Ghi outbox lỗi (database hỏng) thì chỉ ghi log.
4. **Sự kiện mới** (chi tiết ở `docs/api/events.md`):
   - `admin_alert.created`: approval, payment, marketplace và gói chung → user-service.
   - `order_check.held`: approval-service → marketplace-service, khi đơn chạm luật và chờ admin.
   - `earnings.released`: payment-service → marketplace-service, khi tiền shop (và hoa hồng, nếu có) vào số dư khả dụng.
   - `affiliate_commission.reversed`: payment-service → marketplace-service, khi hoa hồng bị hủy hoặc giảm.
   - `wallet.adjusted`: payment-service → marketplace-service, khi điều chỉnh ví đã thực thi trên một ví.
5. **Tắt email theo nhóm:** cột `muted_email_groups` (mảng nhóm) ở bảng `users` của user-service; API `GET`, `PUT /me/notification-settings`. Web: mục "Email thông báo" ở trang Hồ sơ, hiện nhóm "Quản trị" chỉ khi tài khoản có bộ quyền admin.
6. **Ngưỡng sắp hết hàng:** cột `low_stock_threshold` ở bảng `shops` (để trống là tắt, mặc định tắt), sửa ở Kênh người bán → Cài đặt bán hàng. Báo khi số còn bán được (tồn kho trừ đang giữ) của một phân loại đi từ trên ngưỡng xuống bằng hoặc dưới ngưỡng lúc có đơn mới.

## 4. Chưa làm

- App mobile hiển thị các loại mới và màn cài đặt email: ghi vào `apps/native/README.md` cho người làm app.
- Thông báo đẩy ra điện thoại (push), bot Telegram: để sau.
