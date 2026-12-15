# Quyết định: thử tải Flash Sale và trực quan hóa (việc 1 của "chứng minh trước hội đồng")

Chủ đồ án chốt ngày 03/12/2026 qua bảng câu hỏi. Mục tiêu: chứng minh trước hội đồng điều mà web thường không làm được: **nhiều người cùng tranh mua một lúc, sàn vẫn chạy, tự tăng số bản, và bán đúng số suất, không lố một suất nào**. Ý tưởng gốc ở `docs/trien-khai/06-y-tuong-mo-rong.md` mục 2.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Công cụ tạo tải | **k6** (Grafana Labs), chạy trên laptop hoặc Cloud Shell, không nằm trong code sàn. Kịch bản ở `load-test/`. |
| 2 | Phí GHN lúc tải cao | **Nhớ phí theo tuyến** (nơi gửi, nơi nhận, cân nặng) 5 phút trong bộ nhớ service; nhiều yêu cầu cùng tuyến cùng lúc chỉ gọi GHN một lần; phí dự phòng khi GHN lỗi không nhớ. Dùng luôn cho ngày thường. |
| 3 | Chuẩn bị khung Flash Sale | **Lệnh chuẩn bị** đặt 10 suất của một sản phẩm rẻ (dưới mức đơn COD phải duyệt) vào **khung đang chạy**, bổ sung tồn nếu thiếu. Chỉ dùng cho kiểm thử, lịch sử tồn ghi rõ "Thử tải". |
| 4 | Tự co giãn | **HPA** marketplace-service 2 → 4 bản theo CPU 60%; **PDB** giữ tối thiểu 1 bản mỗi service khi rút máy. |
| 5 | Tài khoản thử | 200 tài khoản `loadtest001…200@example.com` (đã xác minh, có địa chỉ), mật khẩu như tài khoản demo. **Dọn sau test**: chính các tài khoản này tự hủy đơn qua API, đi đúng luồng hủy (trả tồn, trả suất, phát sự kiện). |
| 6 | Tải nền | Có: người xem hàng tăng dần tới 100 trong 1 phút, giữ 1,5 phút; ở giây 60, 200 người cùng bấm mua. |
| 7 | Trực quan hóa | **Cả 3 lớp**: bảng web có sẵn của k6; Grafana trong cụm; trang **Phòng theo dõi Flash Sale** trong Quản trị. |
| 8 | Phòng theo dõi lấy số liệu | **Đẩy qua Socket.IO sẵn có**: mỗi đơn giá Flash được đặt hoặc hủy, sàn báo trang tải lại. |
| 9 | Mở Grafana | `https://hktech.space/grafana/`, **phải đăng nhập** (mật khẩu admin trong Secret), không xem ẩn danh. |
| 10 | Số liệu k6 vào Grafana | k6 gửi vào Prometheus qua đường `https://hktech.space/prom/api/v1/write` có **Basic Auth**; chỉ mở đúng đường ghi này. |

## 2. Điểm Claude tự quyết (chủ đồ án có thể đổi)

1. Sản phẩm thử tải: hàng bán chạy nhất của Galaxy Hub có giá 100.000–2.000.000đ, giá Flash giảm 20%. Đổi được bằng biến `LOADTEST_PRODUCT_ID`, số suất bằng `LOADTEST_QUANTITY`.
2. Người mua thử chỉ mua COD để không đụng VNPay; mỗi người mua 1 cái (giới hạn mỗi người 2 cái vẫn giữ).
3. Đặt hàng đúng lúc suất vừa hết thì sàn trả `CHECKOUT_CHANGED`; kịch bản k6 xem lại đơn rồi đặt một lần nữa như người thật (lần sau tính giá thường). 409 không tính là lỗi.
4. Kết quả đúng được kiểm ở 3 nơi: lệnh `loadtest:verify` (đếm trong database), ô "Không vượt suất" ở Phòng theo dõi, và số đơn giá Flash của k6.
5. Prometheus, kube-state-metrics, Grafana đặt trên `san-master` (máy điều khiển, gần như rảnh) để không tranh CPU với 2 worker đang chịu tải; dữ liệu Prometheus giữ 2 ngày trong emptyDir.
6. Grafana đọc database bằng tài khoản `grafana_ro` chỉ được đọc 4 bảng (`flash_sale_items`, `orders`, `shop_orders`, `outbox_events`), không đọc bảng người dùng.
7. Deployment marketplace-service bỏ dòng `replicas`: số bản do HPA quyết, `kubectl apply` lại không đè về 2. Lần apply đầu sau khi bỏ dòng này, Kubernetes có thể hạ còn 1 bản vài giây rồi HPA nâng lại 2.
8. Không đo RabbitMQ trong Grafana (image `rabbitmq:3.13-alpine` chưa bật plugin đo); thay bằng số sự kiện chờ gửi trong bảng outbox, đúng chỗ báo sự kiện bị kẹt.

## 3. Thành phần

| Thành phần | Nơi |
| --- | --- |
| Nhớ phí GHN | `services/marketplace-service/src/checkout/shipping-fee.service.ts` (+ test) |
| Tài khoản thử | `services/user-service/src/scripts/seed-loadtest.ts`, lệnh `pnpm --filter @san/user-service seed:loadtest` |
| Chuẩn bị, kiểm kết quả | `services/marketplace-service/src/scripts/loadtest.ts` (`prepare`, `verify`) |
| Kịch bản k6 | `load-test/flash-sale.js`, `load-test/cleanup.js`, hướng dẫn `load-test/README.md` |
| Phòng theo dõi | API `GET /admin/flash-sales/monitor`, sự kiện realtime `flash:changed`, trang `/quan-tri/flash-sale/theo-doi` (+ test) |
| HPA, PDB | `infra/k8s/apps/autoscaling.yaml` |
| Prometheus, Grafana | `infra/k8s/monitoring/` (apply riêng), bảng `dashboards/flash-sale.json` |

## 4. Kết quả thử ở máy (04/12/2026)

Máy dev (Windows, 4 service chạy một bản, PostgreSQL trong Docker, GHN dev thật), k6 2.4.0: 100 người xem hàng, ở giây 60 có 200 người cùng mua 10 suất COD.

| Lần | Kết quả | Nguyên nhân và cách sửa |
| --- | --- | --- |
| 1 | 2/200 đặt được, mỗi đơn khoảng 12 giây | **Khóa dòng dùng chung giữ quá lâu**: giao dịch đặt hàng trừ tồn và giữ suất Flash ngay đầu, rồi mới tạo đơn, dòng đơn, sự kiện; 200 giao dịch xếp hàng chờ khóa, hết 17 kết nối database, ai chờ quá 2 giây thì lỗi. Sửa: chuyển các câu giành suất (tồn, suất Flash, lượt voucher, số đã bán) xuống **cuối giao dịch**; cho chờ kết nối tới 10 giây. |
| 2 | 16/200, đúng 10 đơn giá Flash, mỗi đơn khoảng 22 giây | **Chờ vòng tròn kết nối**: trong giao dịch, sàn đọc cấu hình chính sách bằng một kết nối thứ hai; 17 giao dịch giữ 17 kết nối lại cùng chờ thêm kết nối. Sửa: đọc cấu hình **trước khi mở giao dịch**. |
| 3 | **200/200 đặt được**: 10 đơn giá Flash, 190 đơn giá thường sau khi hết suất; 0 đơn lỗi; trung bình 4,3 giây | `loadtest:verify`: KHÔNG BÁN VƯỢT SUẤT, đã bán 10 = 10 món trong đơn. Phòng theo dõi tự cập nhật 10/10 → 0/10 không cần tải lại. |

Lỗi mã 0 còn lại ở lần 3 là do máy chủ dev Vite không chịu nổi vài trăm kết nối; gọi thẳng marketplace: 10.735 yêu cầu, 0 lỗi. Bản thật đi qua NGINX nên không gặp.

Ghi chú trình bày: đúng nghiệp vụ (không bán vượt số suất) có từ đầu nhờ câu SQL có điều kiện; thử tải tìm ra lỗi **chịu tải**, loại lỗi test tự động không bắt được.
