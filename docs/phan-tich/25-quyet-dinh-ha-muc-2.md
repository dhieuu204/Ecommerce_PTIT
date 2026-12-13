# Quyết định: hạ tầng "mức 2", chịu được mất một máy bất kỳ

Chủ đồ án chốt ngày 05/12/2026 qua bảng câu hỏi, sau khi quyết định nâng tài khoản Google Cloud (bỏ giới hạn 8 vCPU của bản dùng thử). Trước đó cụm có 2 điểm chết: `san-master` giữ IP công khai (máy chết là khách không vào được) và `san-data` giữ RabbitMQ, MinIO, Redis và bản chính PostgreSQL. Mục tiêu: **mất một máy bất kỳ, sàn vẫn đủ chức năng**.

Tài liệu này thay phần bố trí máy của `docs/trien-khai/03-cach-trien-khai.md` mục 2 và phần PostgreSQL 2 bản của tài liệu 21 (thành 3 bản). Thứ tự làm và cách quay lui ở mục 5, 6.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Bố trí máy | **8 máy**: 3 máy điều khiển riêng (không chạy ứng dụng), 2 worker, 3 máy dữ liệu. 16 vCPU, 52 GB RAM. |
| 2 | Ảnh (MinIO) | **MinIO phân tán 3 máy dữ liệu × 1 ổ**. Ban đầu chọn 2 máy × 2 ổ; Claude báo lại 4 ổ chia 2 máy thì mất 1 máy chỉ còn đọc, không ghi được (MinIO cần 3/4 ổ để ghi), chủ đồ án chọn thêm `san-data-3`. |
| 3 | RabbitMQ | **3 bản + hàng đợi quorum** (đổi trong gói chung `nest-common`, ảnh hưởng 4 service). |
| 4 | Cửa vào | **Network Load Balancer (passthrough, tầng TCP) của Google** trỏ vào Traefik ở 2 worker; HTTPS vẫn do Traefik + cert-manager. |

## 2. Bố trí

| Máy | Loại | IP nội bộ | Vai trò | Chạy gì |
| --- | --- | --- | --- | --- |
| `san-master` | e2-medium | 10.10.0.10 | điều khiển | k3s server + etcd, Prometheus, Grafana |
| `san-master-2` | e2-medium | 10.10.0.13 | điều khiển | k3s server + etcd |
| `san-master-3` | e2-medium | 10.10.0.14 | điều khiển | k3s server + etcd |
| `san-worker-1` | e2-standard-2 | 10.10.0.11 | ứng dụng | 4 service, web, Traefik, Argo CD |
| `san-worker-2` | e2-standard-2 | 10.10.0.12 | ứng dụng | như trên |
| `san-data` | e2-standard-2 | 10.10.0.20 | dữ liệu | PostgreSQL, RabbitMQ, MinIO (mỗi thứ 1 bản), Redis |
| `san-data-2` | e2-standard-2 | 10.10.0.21 | dữ liệu | PostgreSQL, RabbitMQ, MinIO |
| `san-data-3` | e2-standard-2 | 10.10.0.22 | dữ liệu | PostgreSQL, RabbitMQ, MinIO |
| Load Balancer | (Google) | IP tĩnh `san-ip` | cửa vào | chuyển 80/443 tới Traefik ở 2 worker còn sống |

Máy dữ liệu mới có ổ dữ liệu riêng 30 GB gắn vào `/data` như `san-data` (dữ liệu demo dưới 2 GB).

## 3. Mỗi thành phần chịu lỗi thế nào

| Thành phần | Cách làm | Mất 1 máy |
| --- | --- | --- |
| Bộ điều khiển k3s | 3 server, **etcd nhúng** (đa số 2/3). `san-master` đổi từ SQLite sang etcd bằng `--cluster-init`. | `kubectl`, lập lịch pod, tự dựng lại pod vẫn chạy. Agent k3s tự biết danh sách 3 server. |
| Cửa vào | Network LB giữ IP; kiểm sức khỏe cổng 443 của 2 worker; ServiceLB của k3s mở 80/443 trên 2 worker thay vì `san-master`. | Mất một worker: LB bỏ máy đó sau vài giây. Mất `san-master`: không ảnh hưởng khách. |
| PostgreSQL | CloudNativePG **3 bản** trên 3 máy dữ liệu, sao chép đồng bộ **bắt buộc** (`dataDurability: required`, 1 trên 2 bản phụ xác nhận). | Bản chính chết: nâng bản phụ (~20–60 giây). Không mất giao dịch đã báo thành công, kể cả khi đang thiếu một bản phụ. |
| RabbitMQ | 3 nút một cụm (StatefulSet, tìm nhau qua DNS); **hàng đợi quorum** (Raft, đa số 2/3). | Vẫn nhận và giao tin; service tự kết nối lại nút khác qua Service `rabbitmq`. |
| MinIO | 3 nút × 1 ổ, erasure coding 2 dữ liệu + 1 dự phòng; `MINIO_DRIVE_MAX_TIMEOUT=5s`. | Vẫn đọc và ghi (cần 2/3 ổ), không chậm đi (xem mục 8). |
| Redis | **Giữ 1 bản** trên `san-data` (Claude tự quyết: chỉ là cầu nối Socket.IO giữa các pod, không giữ dữ liệu). | Mất `san-data`: chat và thông báo tức thời chỉ tới người cùng pod marketplace cho tới khi Redis được dựng lại ở máy dữ liệu khác (~1–2 phút). |

## 4. Thay đổi code

- **`packages/nest-common` (EventBus):** hàng chính, `.retry`, `.dlq` khai báo `x-queue-type: quorum`. Hàng đợi cổ điển có sẵn (máy dev, cụm cũ) gặp lỗi khác kiểu (`PRECONDITION_FAILED`): nếu hàng trống thì tự xóa và tạo lại kiểu quorum; còn tin thì giữ hàng cũ, ghi log lỗi để người xử lý (không bao giờ tự xóa tin). Báo cả nhóm vì ảnh hưởng 4 service.
- **`infra/k8s/data`:** PostgreSQL 3 bản; RabbitMQ 3 nút (Service không đầu để tìm nhau, khóa Erlang chung trong Secret); MinIO 3 nút. Ổ của RabbitMQ và MinIO là **PersistentVolume gắn chặt với từng máy** (`data-volumes.yaml`, giống PostgreSQL): pod "-0" nhận ổ ở máy nào thì mãi ở máy đó, máy chết thì pod đứng chờ chứ không chạy sang máy khác mở nhầm ổ của nút khác. Thư mục dữ liệu mới (`/data/rabbitmq-ha`, `/data/minio-ha`) nên bản cũ còn nguyên để quay lui.
- **`marketplace-service`:** đặt quyền đọc công khai cho bucket ảnh ngay khi khởi động (trước chỉ đặt khi có người tải ảnh lên; ảnh chép sang MinIO mới không kèm quyền nên sẽ báo 403).
- **NetworkPolicy:** mở thêm đường giữa các nút RabbitMQ (4369, 25672) và giữa các nút MinIO (9000).
- **Script mới:** tạo máy và Load Balancer (Cloud Shell), cho máy vào cụm và đổi sang etcd (`san-master`), chuyển dữ liệu RabbitMQ/MinIO/PostgreSQL trong một lần bảo trì.
- **Diễn tập:** thêm kịch bản **E** (tắt `san-data`) và **F** (tắt `san-master`).

## 5. Thứ tự trên cụm thật

1. **Chủ đồ án:** nâng tài khoản, đặt cảnh báo ngân sách, xin giới hạn vCPU vùng `asia-southeast1` ≥ 16 (nên 24).
2. **Tạo 4 máy mới** (Cloud Shell). Sàn không bị ảnh hưởng.
3. **Bộ điều khiển 3 máy** (`san-master`): đổi sang etcd (k3s khởi động lại, `kubectl` gián đoạn ~1 phút, pod ứng dụng vẫn chạy), cho `san-master-2`, `san-master-3` vào làm server, `san-data-2`, `san-data-3` vào làm agent, gắn nhãn/taint.
4. **Cửa vào qua Load Balancer** (Cloud Shell + `san-master`): ServiceLB chuyển sang 2 worker, tạo LB, chuyển IP tĩnh từ `san-master` sang LB. Khách gián đoạn **1–2 phút** lúc chuyển IP. Cloudflare không phải đổi (cùng IP).
5. **Một lần bảo trì cho tầng dữ liệu** (`data-ha.sh migrate`, ~10–15 phút sàn dừng; `main` phải đã đổi tag image sang bản có code hàng đợi quorum và bản sửa quyền bucket): tắt 4 service → kiểm hàng đợi RabbitMQ trống → dựng RabbitMQ 3 nút, MinIO 3 nút, PostgreSQL 3 bản → chép ảnh (rclone, so số file và dung lượng), đặt quyền đọc công khai cho bucket ảnh và thử tải một ảnh không đăng nhập, chép database (so số dòng từng bảng như tài liệu 21) → apply `main` → bật service. Lệch bất kỳ chỗ nào: dừng, sàn trỏ về bản cũ.
6. Bộ theo dõi, Argo CD, Cloudflare + khóa tường lửa (theo tài liệu 23, 24; tường lửa trỏ vào Load Balancer).
7. Diễn tập A → F, `verify`.

## 6. Quay lui

| Bước | Quay lui |
| --- | --- |
| 3. etcd | etcd tự chụp bản lưu 12 giờ/lần (`/var/lib/rancher/k3s/server/db/snapshots`); chụp tay một bản ngay trước khi đổi. Máy server mới có thể gỡ bằng `k3s-uninstall.sh`. |
| 4. Cửa vào | Xóa forwarding rule, gắn lại `san-ip` vào `san-master`, bật lại ServiceLB trên `san-master`. |
| 5. Dữ liệu | RabbitMQ, MinIO, PostgreSQL cũ (`rabbitmq-0`, `minio-0`, `postgres-0`) giữ nguyên, chỉ tắt; trỏ service về lại bằng commit trước bước 5. |

## 7. Chi phí

8 máy (5 × e2-standard-2 ≈ 0,083 USD/giờ, 3 × e2-medium ≈ 0,041 USD/giờ, giá bên thứ ba 01/2026) ≈ **13,5 USD/ngày** máy + ổ, IP, Load Balancer ≈ **15 USD/ngày** nếu bật 24/7 (~450 USD/tháng). Chỉ bật khi làm và khi demo; tắt máy vẫn tính tiền ổ, IP, Load Balancer (~1,5 USD/ngày).

## 8. Đã thử trên cụm k3s 8 máy trong Docker (05/12/2026)

Dựng đúng tình trạng cụm thật lúc đó (k3s 1 máy điều khiển dùng SQLite; bản `52d1f27` với PostgreSQL, RabbitMQ, MinIO 1 bản; dữ liệu demo thật), rồi làm theo mục 5.

| Bước | Kết quả |
| --- | --- |
| Đổi sang etcd (`--cluster-init`) | Dữ liệu cụm giữ nguyên (đủ Secret, pod); `kubectl` gián đoạn ~10 giây; pod ứng dụng chạy suốt. |
| 2 máy điều khiển, 2 máy dữ liệu vào cụm | 8 máy Ready, 3 máy `control-plane,etcd`. Máy server mới phải gọi `san-master` bằng IP 10.10.0.10 (có trong chứng chỉ). |
| `data-ha.sh migrate` | 543 ảnh khớp số file và dung lượng; tải ảnh không đăng nhập 200; 4 database khớp số dòng từng bảng (market_db 61 bảng, ~18.760 dòng); PostgreSQL 3/3 (2 bản phụ đồng bộ, trễ 0 byte), RabbitMQ 3/3 nút, MinIO 3/3. |
| Tắt hẳn máy dữ liệu đang giữ bản chính PostgreSQL | Cụm thấy máy chết sau ~50–60 giây; PostgreSQL nâng bản phụ và **ghi được** ngay sau đó; RabbitMQ (hàng quorum) gửi/nhận được **suốt**, kể cả trước khi cụm thấy máy chết; sàn lỗi khoảng 1 phút đầu (chờ đổi bản chính) rồi chạy bình thường. Bật máy lại: tự về 3/3. |
| MinIO khi thiếu 1 nút | Mặc định: ghi nhanh nhưng **mỗi lần đọc chờ ~10 giây**. Đặt `MINIO_DRIVE_MAX_TIMEOUT=2s` hoặc `5s`: đọc ~10 ms, ghi ~12 ms. Chọn 5 giây. |
| Tắt máy điều khiển (`san-master`) | `kubectl` qua `san-master-2` chạy suốt, etcd đa số 2/3; lần đầu sàn **lỗi suốt** vì CoreDNS chỉ có 1 bản nằm trên `san-master`. Sau khi cho CoreDNS 2 bản trên 2 máy: sàn chập chờn ~1 phút đầu (một phần truy vấn DNS rơi vào bản trên máy chết) rồi 5/5 lần gọi thành công; tắt máy điều khiển không chứa CoreDNS thì sàn không ảnh hưởng. |

**Lỗi tìm ra khi thử, đã sửa trước khi chạy trên cụm thật:** CoreDNS (phân giải tên trong cụm) chỉ 1 bản trên `san-master`, máy đó chết là mọi service không tìm được nhau, cụm thật hiện tại cũng mắc (`level2.sh dns`: 2 bản trên 2 máy khác nhau, dựng lại sau 30 giây; k3s không ghi đè khi khởi động lại); ổ hostPath gắn thẳng vào pod làm `minio-ha-0` chạy sang máy khác và mở nhầm ổ của nút khác (đổi sang PersistentVolume gắn chặt); chép ảnh làm mất quyền công khai của bucket (thêm bước đặt quyền trong `migrate` và trong service); MinIO đọc chậm khi thiếu nút (thời gian chờ ổ 5 giây).

**Còn lại có chủ đích:** khoảng 1 phút đầu khi một máy chết (Kubernetes mất ~50–60 giây mới công nhận máy chết) sàn có thể lỗi một phần; rút ngắn được bằng cách giảm `node-monitor-grace-period` nhưng dễ báo nhầm máy chết khi mạng chập chờn, chưa đổi.

**Chưa thử được ở cụm thử:** Network Load Balancer và việc chuyển IP (chỉ có trên Google Cloud; `level2.sh switch` tự kiểm trang mở lại, có `rollback`).

## 9. Chia đều pod ứng dụng trên 2 worker (chủ đồ án duyệt 13/12/2026)

**Vấn đề:** 4 service và web chạy 2 bản, luật chia đều theo máy trước đây là **ưu tiên** (`whenUnsatisfiable: ScheduleAnyway`). Sau một lần máy khởi động lại hoặc một lượt cập nhật, 2 bản có thể nằm chung một worker (thấy ngày 13/12: 2 bản web cùng ở `san-worker-1`), Kubernetes không tự chia lại. Nếu đúng lúc đó máy ấy chết, service đó ngừng hẳn khoảng 30–60 giây chờ dựng lại ở máy kia; trước diễn tập phải kiểm và dời pod bằng tay.

**Đã chốt:**

| # | Việc | Cách làm |
| --- | --- | --- |
| 1 | Chia đều bắt buộc | `topologySpreadConstraints` của 4 service và web: `whenUnsatisfiable: DoNotSchedule`, `maxSkew: 1` theo `kubernetes.io/hostname`, thêm `nodeTaintsPolicy: Honor`. Chỉ tính 2 máy ứng dụng (pod có `nodeSelector hkshop/role: app`). Marketplace khi HPA lên 3–4 bản thì chia 2 + 1 hoặc 2 + 2. |
| 2 | Máy chết vẫn dựng lại được | `nodeTaintsPolicy: Honor`: máy chết (taint `unreachable`, `not-ready`) hoặc đang bảo trì (`unschedulable`) không được tính, nên pod của máy chết vẫn dựng lại ở máy còn lại sau 30 giây (`tolerationSeconds`). |
| 3 | Tự chia lại sau sự cố | **Descheduler** (`kubernetes-sigs/descheduler` v0.37.0, image chính thức `registry.k8s.io`), CronJob mỗi 5 phút ở `infra/k8s/descheduler`, chỉ bật `RemovePodsViolatingTopologySpreadConstraint` cho namespace `san`. Máy sống lại thì trong vòng 5 phút một bản được dời về. Đuổi pod qua API Eviction nên tôn trọng PDB (luôn còn ít nhất 1 bản). Không đụng PostgreSQL, RabbitMQ, MinIO. |

**Còn lại có chủ đích:** cụm chỉ có 2 worker trong một zone. Triển khai thật nên dùng ít nhất 3 worker trải trên nhiều zone, service quan trọng 3 bản, chia bắt buộc theo zone; cần thêm máy nên đồ án không làm.

**Kiểm sau khi lên:** mỗi service một pod trên mỗi worker (`kubectl -n san get pods -o wide`); `kubectl -n san get cronjob descheduler`; log lần chạy gần nhất không có lỗi quyền. Kịch bản C của diễn tập (tài liệu 21) kiểm đúng cấu hình này, không cần dời pod tay trước khi chạy.

## 10. Thử lại khi một máy ứng dụng chết (chủ đồ án duyệt 14/12/2026)

**Đo được ở diễn tập C (14/12):** tắt `san-worker-2` thì khoảng 2 phút có lỗi, đỉnh khoảng 70%. Khoảng 68 giây đầu Kubernetes chưa đánh dấu máy chết nên vẫn liệt kê pod trên máy đó; request đi tới pod chết phải chờ hết giờ (Traefik mở kết nối tới pod web chờ 30 giây, NGINX mở kết nối tới service chờ 60 giây) rồi mới báo lỗi.

**Đã chốt:**

| Chặng | Cách làm |
| --- | --- |
| Traefik → pod web | `ServersTransport fast-dial` (`infra/k8s/ingress.yaml`): mở kết nối quá 2 giây thì bỏ, kết nối rảnh quá 5 giây thì đóng; Middleware `retry` thử lại tối đa 3 lần sang pod web khác. Gắn vào Ingress chính và các đường đăng nhập có giới hạn (`security/rate-limit.yaml`). |
| NGINX (trong pod web) → service | `apps/web/nginx.conf`: `proxy_connect_timeout 2s`, thử lại tối đa 3 lần trong 6 giây khi không kết nối được. Mỗi service khai 3 lần cùng địa chỉ Service để NGINX được thử lại; mỗi kết nối mới Kubernetes chọn ngẫu nhiên một pod nên thường trúng pod còn sống. `max_fails=0` để NGINX không đánh dấu cả service là hỏng. |

Chỉ thử lại khi request chưa gửi được tới pod (lỗi kết nối) nên POST như đặt hàng không bị gửi hai lần; đặt hàng còn có mã phiên đặt hàng chống làm lặp.

**Còn lại có chủ đích:** request đã gửi vào kết nối đang mở tới pod vừa chết vẫn phải chờ hết giờ; Kubernetes vẫn mất khoảng một phút mới nhận ra máy chết (rút ngắn `node-monitor-grace-period` cần khởi động lại k3s trên 3 máy điều khiển và dễ báo nhầm khi mạng chập chờn, chưa làm). Đo lại bằng diễn tập C sau khi lên bản.
