# Quyết định: diễn tập sự cố và PostgreSQL 2 bản (việc 3 của "chứng minh trước hội đồng")

> **Cập nhật 05/12/2026:** PostgreSQL thành **3 bản trên 3 máy dữ liệu**, RabbitMQ và MinIO cũng 3 nút, script `pg-ha.sh` đổi tên thành `data-ha.sh`, diễn tập thêm kịch bản E (tắt máy dữ liệu), F (tắt máy điều khiển): tài liệu 25. Phần dưới giữ nguyên để biết quyết định ban đầu.

Chủ đồ án chốt ngày 04/12/2026 qua bảng câu hỏi. Mục tiêu: cho hội đồng thấy tận mắt rằng **một thành phần chết thì sàn vẫn bán được hàng và không mất đơn nào**. Không chỉ nói "có outbox, có 2 bản" mà tắt thật trước mặt hội đồng, xem số liệu trên Grafana, rồi chạy lệnh kiểm chứng. Bảng Grafana dùng chung bộ theo dõi của tài liệu 20.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Kịch bản | Cả 4: **A** xóa một pod marketplace giữa lúc có khách; **B** tắt RabbitMQ 2 phút; **C** tắt hẳn một máy worker; **D** giết bản chính PostgreSQL. |
| 2 | Database | **Làm HA (chạy nhiều bản, tự chuyển khi một bản chết) cho PostgreSQL** bằng **CloudNativePG** (operator mã nguồn mở, dự án CNCF): 2 bản, sao chép đồng bộ, bản chính chết thì bản phụ tự lên thay. Kịch bản D vì vậy được diễn trước hội đồng, không chỉ để luyện. |
| 3 | Dựng lại pod khi máy chết | Rút từ 5 phút (mặc định của Kubernetes) còn **30 giây** cho 5 Deployment ứng dụng. |
| 4 | Cách chạy | **Script từng bước + kiểm tra cuối** (`infra/k8s/drill/drill.sh`): mỗi kịch bản in kỳ vọng, làm sự cố, theo dõi tới khi hồi phục; `verify` kiểm không có gì kẹt hay lạc. |
| 5 | Ô outbox trên Grafana | Đếm **cả 4 service** (4 nguồn dữ liệu, tài khoản `grafana_ro` chỉ đọc bảng `outbox_events` ở 3 database còn lại). |

## 2. Điểm Claude tự quyết (chủ đồ án có thể đổi)

1. **Bố trí 2 bản PostgreSQL:** bản chính ưu tiên ở `san-data` (ổ dữ liệu riêng `/data/pg`), bản phụ ở `san-worker-1` (`/var/lib/hkshop/pg`), có sẵn chỗ dự phòng ở `san-worker-2`. Hai bản không bao giờ chung một máy. Kịch bản C tắt `san-worker-2` nên không đụng database.
2. **Sao chép đồng bộ, chế độ `preferred`:** mỗi giao dịch chờ bản phụ ghi xong mới báo thành công, nên đổi bản chính không mất đơn đã đặt. Bản phụ chết thì bản chính tự chạy một mình (không treo ghi); lúc đó nếu bản chính cũng chết thì có thể mất vài giao dịch cuối. Muốn tuyệt đối không mất phải chạy 3 bản, vượt số máy hiện có.
3. **Ổ dữ liệu:** PersistentVolume khai báo sẵn trên từng máy (`hostPath`, lớp `pg-local`). Không dùng ổ cục bộ tự cấp của k3s vì nó chỉ ghi vào ổ hệ thống, không đặt được vào ổ `/data` riêng của `san-data`. Thư mục phải thuộc tài khoản số 26 (tài khoản postgres của image CloudNativePG); `data-ha.sh dirs` tạo sẵn.
4. **Không đổi mật khẩu, không đổi Secret của service:** 4 tài khoản service giữ nguyên mật khẩu trong Secret `postgres`; `data-ha.sh secrets` sao sang Secret dạng basic-auth mà CloudNativePG cần. Service chỉ đổi địa chỉ từ `postgres` sang `pg-rw` (Service luôn trỏ vào bản chính).
5. **Chuyển dữ liệu bằng `pg_dump`/`pg_restore` từng database** (không dùng chức năng nhập của CloudNativePG vì nó bỏ chủ sở hữu bảng). Script tắt 4 service trước, chép, **so số dòng của từng bảng** giữa bản cũ và bản mới, lệch là dừng và chưa trỏ sàn sang. Bản cũ `postgres-0` giữ lại để quay lui, tắt bằng `data-ha.sh retire`.
6. **PostgreSQL 16.16** (image `ghcr.io/cloudnative-pg/postgresql:16.16-standard-trixie`), cùng đời 16 với bản cũ và docker-compose; operator **1.30.2**. Image có sẵn `unaccent`, `pg_trgm`.
7. Mỗi database chỉ chủ của nó vào được (`REVOKE CONNECT ... FROM PUBLIC`, như bản cũ); `data-ha.sh harden` làm lại sau khi tạo.
8. **Thứ tự diễn:** A → B → D → C. C tắt máy nên làm cuối; operator có thể nằm trên máy bị tắt và chỉ được dựng lại sau 5 phút, nên `drill.sh d` kiểm operator sẵn sàng trước khi giết bản chính.
9. **Kiểm chứng sau diễn tập** (`drill.sh verify`): outbox 4 service về 0; hàng lỗi `.dlq` của RabbitMQ trống; mọi đơn đặt từ lúc `start` đều có bản ghi kiểm tra ở approval (`order_checks`) và tiền seller ở payment (`seller_earnings`); không đơn COD nào kẹt ở "Chờ kiểm tra" quá 2 phút.
10. Bài tải riêng `load-test/drill.js` (nhẹ, đều 15 phút: 20 người xem, 6 đơn COD mỗi phút) thay vì bài Flash Sale (dồn trong 2 phút), để sự cố xảy ra lúc đang có khách.

## 3. Mỗi kịch bản chứng minh điều gì

| Kịch bản | Làm gì | Sàn chịu được nhờ | Thấy trên Grafana "HK Shop: diễn tập sự cố" |
| --- | --- | --- | --- |
| A. Xóa pod marketplace | `kubectl delete pod` một bản | 2 bản trở lên, PDB, `preStop` 5 giây cho Traefik rút pod ra trước | "Số bản sẵn sàng" giảm 1 rồi về; tỉ lệ lỗi gần như phẳng |
| B. Tắt RabbitMQ 2 phút | `scale statefulset rabbitmq --replicas=0` | Outbox: sự kiện ghi cùng giao dịch với đơn, nằm chờ; service tự kết nối lại sau 5 giây, đẩy hết; inbox bỏ tin trùng | "Sự kiện chờ gửi" tăng rồi về 0; "Đơn COD chờ kiểm tra" tăng rồi về 0; đơn vẫn đặt được |
| C. Tắt máy `san-worker-2` | `gcloud compute instances stop` | Mỗi service 2 bản chia 2 máy, Traefik 2 bản, chờ 30 giây rồi dựng lại | "Máy sẵn sàng" 4 → 3; "Pod trên từng máy" dồn sang `san-worker-1` |
| D. Giết bản chính PostgreSQL | `kubectl delete pod --force` bản chính | CloudNativePG nâng bản phụ; `pg-rw` trỏ sang; Prisma, pg-boss tự kết nối lại | "Vai trò từng bản PostgreSQL" đổi màu; "PostgreSQL: bản chính" đổi tên pod |

## 4. Thành phần

| Thành phần | Nơi |
| --- | --- |
| Cụm PostgreSQL 2 bản | `infra/k8s/data/postgres-ha.yaml` (StorageClass, 3 PersistentVolume, Cluster `pg`, 4 Database) |
| Chuyển dữ liệu, Secret, thư mục, trạng thái | `infra/k8s/data/data-ha.sh` (`secrets`, `dirs`, `migrate`, `status`, `harden`, `retire`) |
| Đổi địa chỉ database | 4 service, Job nạp dữ liệu, Job thử tải, sao lưu, Grafana: `postgres` → `pg-rw` |
| Chờ 30 giây khi máy chết | `tolerations` trong `infra/k8s/apps/*.yaml` |
| Script diễn tập | `infra/k8s/drill/drill.sh` |
| Bài tải | `load-test/drill.js`, hướng dẫn `load-test/README.md` |
| Bảng Grafana | `infra/k8s/monitoring/dashboards/drill.json`; Prometheus đọc thêm số liệu CloudNativePG (cổng 9187); 3 nguồn dữ liệu mới trong `grafana.yaml`; quyền đọc trong `monitoring/setup.sh` |
| Hướng dẫn chạy | `infra/k8s/README.md` (mục Chuyển cụm đang chạy sang PostgreSQL 2 bản, mục Diễn tập sự cố) |

Không đổi code của 4 service: diễn tập ở máy cho thấy outbox, Prisma và pg-boss đã tự hồi phục (mục 5).

## 5. Kết quả thử (04/12/2026)

Thử ở máy bằng docker-compose (sàn dev chạy thật) và một cụm k3s `v1.37.2+k3s1` dựng trong Docker giống cụm thật (4 máy cùng tên, cùng nhãn và taint, CloudNativePG 1.30.2, dữ liệu dev chép vào).

| Thử | Kết quả |
| --- | --- |
| B ở máy: tắt RabbitMQ, đặt 2 đơn COD | Đặt được (201, khoảng 100 ms); outbox marketplace = 2; đơn ở "Chờ kiểm tra". Bật lại: khoảng 20 giây sau outbox về 0, cả 2 đơn sang "Chờ xác nhận" |
| Khởi động lại PostgreSQL ở máy | Lỗi khoảng 7 giây rồi đặt hàng chạy lại; không service nào sập; job pg-boss chạy tiếp |
| `data-ha.sh migrate` trên cụm thử | 4 database, 111 bảng, 48.133 dòng khớp từng bảng; bản chính `san-data`, bản phụ `san-worker-1`, sao chép đồng bộ, chậm 0 byte |
| Quyền sau khi chuyển | Mỗi service vào được database của mình, là chủ mọi bảng; `payment_svc` vào `market_db` bị chặn; `unaccent`, `pg_trgm` chạy; tài khoản sao lưu vào được |
| D: ghi liên tục mỗi 0,5 giây, giết bản chính | Bản phụ lên thay; không ghi được khoảng 22 giây (2 lần lỗi); **158/158 dòng đã ghi còn đủ**; bản cũ tự quay lại làm bản phụ |
| C: tắt máy `san-worker-2` (dừng container) | Máy bị đánh NotReady sau 53 giây; pod thay thế chạy ở máy còn lại sau 86 giây |
| `drill.sh verify` | 283 đơn đối chiếu: approval, payment đủ; xóa thử 1 dòng `order_checks` thì báo "thiếu 1", CHƯA ĐẠT |
| Bảng Grafana trên cụm thử | Mọi ô có số liệu (máy, RabbitMQ, bản chính, outbox 4 service, vai trò từng bản, hạ tầng, số bản từng service, pod từng máy); ô k6 có số khi chạy `drill.js` |

Lỗi tìm ra nhờ cụm thử và đã sửa: Prometheus, kube-state-metrics, Grafana ghim vào `san-master` nhưng thiếu quyền chạy trên máy có taint `CriticalAddonsOnly` (lên cụm thật sẽ đứng ở Pending); thư mục `hostPath` thuộc `root` nên PostgreSQL không ghi được.

Chưa chạy trên cụm thật (máy Google Cloud đang tắt). Khi cụm lên bản này, ghi kết quả từng kịch bản vào `docs/trien-khai/04-nhat-ky-trien-khai.md`.

## 6. Giới hạn (nói rõ với hội đồng)

- **Cửa vào chỉ có một:** tắt `san-master` thì người ngoài không vào được (chỉ máy này có IP công khai).
- **RabbitMQ, Redis, MinIO vẫn một bản** trên `san-data`. RabbitMQ chết thì đơn vẫn đặt được (kịch bản B); Redis chết thì chat, thông báo realtime giữa các pod tạm không đi; MinIO chết thì không tải được ảnh mới. Tắt hẳn `san-data` thì bản phụ PostgreSQL lên thay nhưng 3 thành phần này dừng tới khi máy bật lại.
- PostgreSQL 2 bản đổi bản chính mất khoảng 20–30 giây; yêu cầu nào rơi vào khoảng đó báo lỗi, người dùng bấm lại là được.
