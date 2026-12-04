# Quyết định: trang Sức khỏe hệ thống (việc 4 của "chứng minh trước hội đồng")

Chủ đồ án chốt ngày 04/12/2026 qua bảng câu hỏi. Mục tiêu: admin xem được ngay trên web các phần của sàn đang khỏe hay hỏng, không phải mở Grafana hay gõ `kubectl`. Khi diễn tập (tài liệu 21) trang này đặt cạnh Grafana: Grafana cho thấy đường số liệu theo thời gian, trang này cho thấy **từng service đang thấy gì** và sửa được hàng lỗi ngay.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Hiện gì | Service còn trả lời không và **bản (pod) nào trả lời**, thời gian trả lời, đã chạy bao lâu, RAM; database; RabbitMQ và outbox; job hẹn giờ pg-boss; **phiên bản đang chạy** (mã commit của image). |
| 2 | Thao tác | **Xem và gửi lại tin trong hàng lỗi** (`.dlq`): bắt nhập lý do, ghi nhật ký thao tác. Không có nút khởi động lại hay tắt service. |
| 3 | Cách cập nhật | **Gọi lại mỗi 5 giây** (không dùng realtime). Tab bị ẩn thì ngừng gọi; có nút Làm mới. |
| 4 | Ai xem | Chỉ admin có bộ quyền **`SYSTEM`**. |

Vì sao không realtime: đẩy số liệu tức thời phải đi qua RabbitMQ hoặc Socket.IO của marketplace, mà đó chính là những phần có thể hỏng khi có sự cố; trang sẽ đứng im đúng lúc cần xem nhất. Gọi thẳng từng service mỗi 5 giây thì service nào chết chỉ ô của service đó báo đỏ, các ô khác vẫn chạy. 5 giây đủ nhanh cho mắt người, tải lên service không đáng kể (4 câu SQL nhỏ mỗi lần).

## 2. Điểm Claude tự quyết (chủ đồ án có thể đổi)

1. **Đặt trong gói chung** `packages/nest-common` (`src/system`), giống `GET /admin/audit-logs`: cả 4 service có sẵn, không service nào phải viết thêm. Không thêm bảng, không thêm sự kiện.
2. **Mỗi phần kiểm tối đa 3 giây.** Database treo thì phần database báo lỗi, câu trả lời vẫn về; database lỗi thì bỏ qua outbox và số liệu job (vẫn liệt kê tên job đã khai báo).
3. **RabbitMQ:** với mỗi loại sự kiện service nhận, đếm 3 hàng: hàng chính (chờ xử lý, số bản đang nhận), `.retry` (chờ thử lại), `.dlq` (hết lượt thử). Đếm bằng một kênh tạm, không đụng kênh đang nhận tin.
4. **Gửi lại tin lỗi** chuyển tin từ `.dlq` về hàng chính, bỏ bộ đếm số lần thử (tin được thử lại từ đầu). Mỗi tin: gửi sang hàng chính, chờ RabbitMQ xác nhận, rồi mới xóa khỏi `.dlq`, nên không mất tin; nếu đứt giữa chừng thì tin còn ở `.dlq` hoặc có hai bản, inbox (luật kiến trúc số 4) bỏ bản trùng. Mỗi lần tối đa 1.000 tin. Gửi lại khi chưa sửa nguyên nhân thì tin lại rơi vào `.dlq` sau 3 lần thử lại (10 giây, 1 phút, 5 phút).
5. **Job hẹn giờ:** đọc thẳng bảng của pg-boss (`pgboss.job` và `pgboss.archive` 7 ngày): lần chạy xong gần nhất, số lần lỗi hẳn trong 24 giờ, đang chờ, đang chạy.
6. **Phiên bản:** CI truyền mã commit vào image (`APP_VERSION` cho service, `VITE_APP_VERSION` cho web). Chạy dev thì hiện `dev`. Các phần chạy khác phiên bản (đang cập nhật dở) thì thanh trên cùng ghi rõ.
7. **Bản đang chạy:** mỗi lần gọi có thể trúng một pod khác (marketplace có 2 bản trở lên), nên trang nhớ các bản đã trả lời trong 1 phút qua và hiện cả danh sách; bản vừa trả lời có viền cam.
8. **Ngưỡng màu** (chỉ để hiển thị, đặt ở đầu file trang web):
   - **Đỏ:** service không trả lời, hoặc database lỗi.
   - **Vàng:** chưa kết nối RabbitMQ; có tin trong hàng lỗi; có hàng đợi không bản nào nhận; outbox có tin chờ quá 60 giây; pg-boss chưa bật; có job lỗi trong 24 giờ.
   - **Xanh:** còn lại.

## 3. Thành phần

| Thành phần | Nơi |
| --- | --- |
| API `GET /admin/system/health`, `POST /admin/system/failed-events/replay` | `packages/nest-common/src/system` (cả 4 service) |
| Đếm hàng đợi, gửi lại tin lỗi | `EventBus.queueStatus()`, `EventBus.replayFailed()` |
| Danh sách job đã khai báo | `JobService.definitions()` |
| Trang web | `/quan-tri/suc-khoe-he-thong` (`apps/web/src/pages/admin/system-health.tsx`), menu Hệ thống |
| Phiên bản | `services/Dockerfile`, `apps/web/Dockerfile`, `.github/workflows/ci.yml` |
| Test | `packages/nest-common/src/system/system-health.spec.ts` |

## 4. Dùng khi diễn tập (tài liệu 21)

| Kịch bản | Trên trang này |
| --- | --- |
| A. Xóa pod marketplace | Danh sách bản của "Sàn" có tên pod mới; pod cũ biến mất sau 1 phút. |
| B. Tắt RabbitMQ | Cả 4 ô vàng "Chưa kết nối RabbitMQ", outbox tăng; bật lại thì về xanh, outbox về 0. |
| C. Tắt máy worker | Các ô vẫn xanh (bản còn lại trả lời), danh sách bản ngắn lại. |
| D. Giết bản chính PostgreSQL | Cả 4 ô đỏ "Database lỗi" vài giây rồi về xanh. |

Sau diễn tập, nếu ô nào có tin trong hàng lỗi: xem nguyên nhân trong log, sửa, rồi bấm "Gửi lại" ở dòng của loại sự kiện đó.
