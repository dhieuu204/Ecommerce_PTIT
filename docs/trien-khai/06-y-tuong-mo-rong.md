# Ý tưởng mở rộng sau khi triển khai (chưa duyệt, chưa làm)

Ghi lại từ buổi trao đổi ngày 26/11/2026 trong lúc triển khai (DEPLOY-01), để làm tiếp và dùng khi viết báo cáo. Mục nào làm thì viết tài liệu quyết định riêng trong `docs/phan-tich/` cho chủ đồ án duyệt trước, rồi mới code.

Thứ tự đã thống nhất: **deploy chạy được trước** → giảm kích thước image → kịch bản thử tải (mục 2) → Cloudflare proxy → tính năng khác (mục 4, 5).

## 1. Giảm kích thước image service (nên làm trước khi đẩy lên ghcr)

- Hiện trạng: 4 image service khoảng **1,2 GB mỗi cái** (tag `6cfad7d`), image web khoảng 80 MB.
- Vấn đề: khi một bản dựng lên ở máy chưa có image (tắt worker, HPA tăng bản), máy phải tải 1,2 GB nên chậm; mỗi lần cập nhật cũng đẩy và kéo nặng.
- Hướng làm: Dockerfile nhiều tầng, tầng cuối chỉ giữ thư viện cần khi chạy (bỏ công cụ build, devDependencies). Mục tiêu khoảng 200–300 MB. Đo trước và sau để đưa số liệu vào báo cáo.
- Lưu ý: hiện migration chạy lúc container khởi động (`prisma migrate deploy` trong CMD), nên vẫn phải giữ Prisma CLI, hoặc tách migration ra Job riêng.

## 2. Kịch bản demo chính: tranh mua Flash Sale khi tải cao, giữa chừng tắt một máy

Đề xuất ưu tiên số 1 vì chứng minh kiến trúc cả đồ án (nghiệp vụ đúng khi tranh chấp, tự co giãn, chịu lỗi) và cho số liệu thật cho báo cáo.

Kịch bản (khoảng 3 phút):

1. Mở một Flash Sale 10 suất.
2. Tăng sẵn số bản marketplace trước giờ mở sale (giống các sàn lớn làm), để HPA lo phần tăng thêm.
3. Công cụ thử tải (đề xuất k6, chạy trên laptop hoặc Cloud Shell, không đưa vào code sàn; phải hỏi chủ đồ án trước khi dùng) giả lập 200 người cùng mua.
4. Một bên xem `kubectl get pods -w`: marketplace tự tăng bản (HPA theo CPU); bên kia trang sàn vẫn mở được.
5. Giữa lúc tải, tắt `san-worker-1`; Kubernetes dựng lại bản trên máy còn lại.
6. Kết quả phải đạt: đúng 10 đơn thành công, không bán vượt số suất, không đơn trùng, không mất đơn, tồn kho và số đã bán khớp.

Không tốn thêm máy:

- Máy tạo tải là laptop hoặc Cloud Shell (miễn phí, không tính vào 8 vCPU).
- Bản tăng thêm chạy trên 2 worker hiện có (4 vCPU, 16 GB). Đặt `requests` CPU nhỏ và `maxReplicas` vừa sức (ví dụ marketplace 2 → 4).
- Bộ đo CPU (metrics-server) có sẵn trong k3s.
- Không thêm máy được: tài khoản dùng thử giới hạn 8 vCPU và đang dùng đủ.

Lưu ý:

- Máy dữ liệu (2 vCPU) dễ nghẽn trước: phần tải nền tập trung vào xem sản phẩm và tìm kiếm, phần đặt hàng chỉ ở đợt tranh mua.
- Người mua giả lập trả COD, không gọi VNPay. Cần script tạo sẵn khoảng 200 tài khoản thử, dùng chung vài địa chỉ.
- Không bắn tải vào GHN môi trường dev (xem mục 3).
- Thử tải trước khi bật Cloudflare proxy, hoặc cho IP máy tạo tải đi qua, để khỏi bị chặn vì giống tấn công.
- Chi phí: dữ liệu trả về vài GB, vài nghìn đồng, trừ vào tiền dùng thử.

## 3. Nhớ phí GHN theo tuyến

- Hiện trạng: mỗi lần xem trước đơn và đặt hàng, `ShippingFeeService.quote` (`services/marketplace-service/src/checkout/shipping-fee.service.ts`) gọi GHN tính phí cho từng shop, không có bộ nhớ đệm, chờ tối đa 8 giây; GHN lỗi thì dùng phí cố định.
- Vấn đề khi thử tải: 200 người mua là khoảng 400 lần gọi GHN dev trong vài giây. GHN dev là máy chủ thử dùng chung, có thể khóa token. Số đo bị lẫn tốc độ GHN. Lúc chờ GHN service không tốn CPU nên HPA không tăng bản.
- Phương án A (đề xuất): nhớ phí theo (quận gửi, phường gửi, quận nhận, phường nhận, cân nặng) trong vài phút, ngay trong bộ nhớ của service, không thêm thư viện. Sàn thật cũng làm vậy.
- Phương án B (dự phòng): tạm bật GHN mô phỏng trong lúc thử tải, demo phải nói rõ phí là mô phỏng.

## 4. Phát hiện giao dịch bất thường

- Không làm học máy: không có dữ liệu thật và ca gian lận đã xác nhận; tự sinh dữ liệu để huấn luyện thì mô hình chỉ học lại luật mình đặt.
- Làm **chấm điểm theo luật**: mỗi dấu hiệu cộng điểm, vượt ngưỡng thì **giữ lại chờ admin duyệt** (không tự chặn). Ngưỡng nằm ở trang Cấu hình. Có trang danh sách cảnh báo kèm lý do. Khách quen (nhiều đơn hoàn tất) được trừ điểm.
- 4 loại gắn với tính năng đã có:

| Loại | Dấu hiệu | Gắn với |
| --- | --- | --- |
| Lạm dụng voucher | Nhiều tài khoản cùng số điện thoại hoặc địa chỉ; tài khoản mới dùng mã ngay | Voucher, Free Ship |
| Gian lận cộng tác viên | Người mua trùng địa chỉ với CTV; tỉ lệ hủy hoặc trả cao | P7 |
| Đánh giá ảo | Người đánh giá trùng địa chỉ chủ shop; nhiều 5★ dồn trong thời gian ngắn | P6 |
| Đơn COD rủi ro | Nhiều đơn COD giao thất bại; đơn lớn từ tài khoản mới | Kiểm tra đơn ở approval-service |

- Thống kê: thêm một luật doanh số shop tăng vọt so với chính shop đó các tuần trước.
- Demo bằng lệnh tạo tình huống (ví dụ `pnpm demo:fraud`) rồi mở trang admin.
- Rủi ro bắt nhầm (gia đình chung địa chỉ, khách tranh Flash Sale, khách mới mua laptop, thanh toán lỗi do sai OTP…): giảm bằng cộng nhiều dấu hiệu, giữ chờ duyệt thay vì chặn, chạy chế độ chỉ cảnh báo lúc đầu.
- Ưu tiên làm loại 1 và 2 trước.

## 5. Tính năng mua sắm khác (sàn chưa có)

| Tính năng | Khối lượng | Ghi chú |
| --- | --- | --- |
| So sánh sản phẩm (2–3 máy, thông số cạnh nhau) | Vừa | Hợp sàn điện tử nhất; cần thông số có cấu trúc |
| Báo khi giảm giá hoặc có hàng lại | Nhỏ | Dùng lại thông báo và email |
| Đã xem gần đây, Thường được mua cùng | Nhỏ | "Mua cùng" tính từ đơn trong dữ liệu demo |
| Hỏi đáp sản phẩm công khai | Vừa | Thêm 1 bảng |
| Bảo hành điện tử | Lớn | Phiếu bảo hành sinh khi đơn hoàn tất |

Trợ lý AI tư vấn mua hàng: ngày 28/11/2026 chủ đồ án muốn làm, dùng Gemini gói miễn phí; kế hoạch ở `docs/phan-tich/17-quyet-dinh-tro-ly-ai.md`.

Không khuyên lúc này: trả góp (VNPay sandbox không có, chỉ mô phỏng được), Grafana/Prometheus (nặng với 8 vCPU).

## 6. Cho báo cáo: hạ tầng đầy đủ khi chạy thật

Phạm vi đồ án đã chốt chỉ chịu lỗi ở tầng ứng dụng (`01-may-ao.md`). Bản đầy đủ khi chạy thật:

| Tầng | Demo hiện tại | Đầy đủ |
| --- | --- | --- |
| Cửa vào | 1 IP trên `san-master`, Cloudflare chỉ làm DNS | Cloudflare proxy (CDN, chống DDoS, tường lửa web, giới hạn số lần gọi) rồi bộ cân bằng tải của Google |
| Máy điều khiển | 1 máy | 3 máy, hoặc GKE |
| Ứng dụng | 2 worker, mỗi service 2 bản | Ít nhất 3 worker trên 3 vùng, tự thêm bản và tự thêm máy, giới hạn số bản dừng cùng lúc khi bảo trì |
| Database | 1 Postgres | Có bản sao tự lên thay (CloudNativePG hoặc Cloud SQL), khôi phục về thời điểm bất kỳ |
| Hàng đợi, cache | RabbitMQ, Redis mỗi thứ 1 bản | RabbitMQ cụm 3 máy, Redis có dự phòng |
| Ảnh | MinIO 1 bản | Google Cloud Storage hoặc MinIO cụm, qua CDN |
| Sao lưu | Hằng ngày ra ổ `san-data` | Sang vùng khác, diễn tập khôi phục định kỳ |
| Giám sát | `kubectl` | Prometheus, Grafana, Loki, OpenTelemetry, cảnh báo |
| CI/CD | Build trên laptop | GitHub Actions (test, build, quét lỗ hổng), Argo CD, có môi trường staging |
| Bảo mật | Secret tạo tay | Secret Manager hoặc Vault, NetworkPolicy, quét image |

Chi phí bản đầy đủ: khoảng 15–25 máy hoặc dịch vụ có sẵn, vài trăm USD/tháng (ước lượng thô).

Lấy được cho demo mà không tốn máy: Cloudflare proxy, HPA kèm thử tải, NetworkPolicy (k3s có sẵn bộ thực thi), GitHub Actions build image, sao lưu hằng ngày.

### Các sàn lớn làm thế nào (kiến thức tổng hợp từ bài chia sẻ công khai)

- Với sàn, chịu tải là một phần của HA: ngày sale quá tải thì khách thấy như sàn sập. Ngày thường ưu tiên HA, ngày sale ưu tiên chịu tải.
- Tự co giãn quá chậm cho đỉnh tức thời (thêm pod vài chục giây, thêm máy vài phút), nên **tăng máy sẵn trước giờ sale**, tự co giãn chỉ lo phần bất ngờ.
- Thử tải trên chính hệ thống thật với đơn giả gắn nhãn (Alibaba trước 11.11; đỉnh 11.11 năm 2020 công bố khoảng 583.000 đơn/giây).
- Phòng chờ ảo, giới hạn số lần gọi, tạm tắt tính năng phụ để dồn sức cho xem hàng và đặt hàng.
- Flash Sale tách riêng: trừ suất trong bộ nhớ nhanh (Redis) trước, đơn vào hàng đợi tạo dần.
- Chia hệ thống thành ô độc lập (cell-based architecture), nhiều trung tâm dữ liệu, cố tình gây lỗi để tập (chaos engineering).
- Tiền và tồn kho chính xác tuyệt đối; số lượt bán, gợi ý cho phép lệch vài giây.

Đồ án đã có bản thu nhỏ: trừ suất bằng SQL có điều kiện, chống làm lặp, outbox, số dư không âm, GHN lỗi thì dùng phí dự phòng, 2 bản mỗi service.

### Container so với máy ảo

- Container khởi động vài giây (máy ảo vài phút), nhẹ hơn, chạy được nhiều trên một máy, cùng một image chạy giống nhau ở mọi nơi. Kubernetes thêm tự phục hồi, cập nhật thay dần, quay về bản cũ.
- Nhưng HA và co giãn không chỉ container mới làm được: nhóm máy ảo tự co giãn đã có từ lâu, chỉ chậm hơn. Điều quyết định là ứng dụng không giữ trạng thái (JWT, chat qua Redis, outbox, chống làm lặp).
- Thực tế kết hợp cả hai: container chạy trên máy ảo (k3s trên 4 máy Google), nên có hai tầng co giãn: pod (giây) và máy (phút).
- Nhược điểm: cách ly kém hơn máy ảo, database trong container khó hơn (đồ án tách database ra `san-data`), thêm độ phức tạp vận hành.
