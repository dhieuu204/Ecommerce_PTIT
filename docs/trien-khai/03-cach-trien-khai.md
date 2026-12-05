# Cách triển khai HK Shop lên Kubernetes (k3s) trên Google Cloud và các bước làm

Mã việc: **DEPLOY-01**. Lệnh tạo máy trên Google Cloud ở `05-tao-may-google-cloud.md`, cách nối đối tác thật ở `02-tich-hop-doi-tac.md`. Mọi việc đã làm, lỗi gặp và cách xử lý ghi ở `04-nhat-ky-trien-khai.md` (dùng để viết báo cáo).

`01-may-ao.md` là phương án xin máy của công ty (5 máy, 16 vCPU). Ngày 26/11/2026 chủ đồ án chuyển sang **Google Cloud**, bố trí lại ở mục 2 dưới đây.

## 1. Chọn cách nào

**Cách dùng: cụm Kubernetes k3s trên 4 máy ảo Google Compute Engine** (máy ảo của Google Cloud), vùng Singapore, tài khoản dùng thử $300.

| Thành phần | Dùng gì | Vì sao |
| --- | --- | --- |
| Máy | **Google Compute Engine**, vùng `asia-southeast1` (Singapore) | Gần Việt Nam nhất; tài khoản dùng thử có $300 trong 90 ngày |
| Cụm máy | **k3s**: bản Kubernetes gọn nhẹ, cài bằng một lệnh, đủ các khái niệm Kubernetes chuẩn (Pod, Deployment, Service, Ingress, Secret) | Kế hoạch yêu cầu demo trên Kubernetes; k3s ít tốn tài nguyên, hợp máy 2 vCPU |
| Đóng gói ứng dụng | **Image Docker** từ 2 Dockerfile đã có (`services/Dockerfile` cho 4 service, `apps/web/Dockerfile` cho web) | Không phải viết lại; đã chạy thử bằng `pnpm app:up` |
| Kho image | **GitHub Container Registry (ghcr.io)** | Miễn phí, gắn với repo |
| Mô tả hệ thống | File YAML Kubernetes trong `infra/k8s/`, gom bằng **Kustomize** (có sẵn trong `kubectl`) | Không cần cài thêm công cụ như Helm |
| Cửa vào | **Traefik** có sẵn trong k3s, 2 bản chạy trên 2 worker; bộ cân bằng tải có sẵn của k3s (ServiceLB) chỉ mở cổng 80/443 trên `san-master` (máy duy nhất có IP công khai) rồi chuyển vào Traefik | Ingress NGINX (stack chốt ban đầu) đã ngừng phát triển từ 3/2026, không còn vá lỗi bảo mật; Traefik được k3s cài sẵn, vẫn phát triển, hỗ trợ Ingress và cert-manager. Chủ đồ án đổi ngày 26/11/2026 |
| HTTPS | **cert-manager + Let's Encrypt**: tự xin và gia hạn chứng chỉ miễn phí cho tên miền riêng của chủ đồ án | VNPay, GHN và Google bắt buộc gọi về bằng HTTPS |
| Dữ liệu | PostgreSQL, RabbitMQ, Redis, MinIO chạy trong cụm, **ghim vào máy `san-data`**, lưu ở ổ riêng `/data`. Từ 04/12/2026 PostgreSQL chạy **2 bản bằng CloudNativePG** (bản phụ ở `san-worker-1`, sao chép đồng bộ, tự đổi bản chính; tài liệu `docs/phan-tich/21-quyet-dinh-dien-tap-va-ha-database.md`) | Dữ liệu nằm riêng một máy, tắt máy ứng dụng không mất dữ liệu; bản chính PostgreSQL chết thì bản phụ lên thay sau khoảng 20–30 giây |
| Ứng dụng | Mỗi service và web chạy **2 bản**, chia ra `san-worker-1` và `san-worker-2` | Tắt một máy, bản ở máy kia vẫn phục vụ; Kubernetes tự dựng lại bản bị mất |
| Cập nhật database | Mỗi service tự chạy `prisma migrate deploy` lúc khởi động (đã có trong Dockerfile; Prisma có khóa nên 2 bản chạy cùng lúc vẫn an toàn) | Không thêm bước tay |
| Dữ liệu demo | Một **Job** Kubernetes chạy `seed:demo` | Có sẵn shop, sản phẩm, voucher, Flash Sale để trình diễn |

**Ai làm gì:** Claude viết file và đưa lệnh; chủ đồ án chạy lệnh (Cloud Shell của Google hoặc SSH) rồi gửi lại kết quả. Bí mật (mật khẩu, khóa đối tác) chủ đồ án tự nhập trên máy, không gửi qua chat.

**Phương án dự phòng** (nếu cụm gặp sự cố sát buổi demo): chạy cả hệ thống trên một máy bằng Docker Compose (`pnpm app:up`, đã có). Không demo được phần chịu lỗi của Kubernetes, chỉ để sàn vẫn chạy.

## 2. Máy ảo trên Google Cloud: 4 máy, đúng 8 vCPU

> **Từ 05/12/2026 chuyển sang "mức 2": 8 máy, 16 vCPU, 52 GB RAM** (chủ đồ án nâng tài khoản, bỏ giới hạn 8 vCPU): thêm `san-master-2`, `san-master-3` (máy điều khiển, k3s + etcd), `san-data-2`, `san-data-3` (máy dữ liệu); PostgreSQL, RabbitMQ, MinIO mỗi thứ 3 bản; khách vào qua Network Load Balancer của Google trỏ vào 2 worker thay vì IP gắn vào `san-master`. Bố trí, lý do, kết quả thử: `docs/phan-tich/25-quyet-dinh-ha-muc-2.md`. Bảng dưới là bố trí 4 máy ban đầu.

Tài khoản dùng thử chỉ cho chạy **tối đa 8 vCPU cùng lúc**, nên bỏ máy `san-gateway` riêng của phương án công ty: trên Google Cloud mỗi máy ra Internet được, cửa vào gộp vào `san-master`.

| Tên máy | Loại máy | vCPU | RAM | Ổ | IP nội bộ | Chạy gì |
| --- | --- | --- | --- | --- | --- | --- |
| `san-master` | e2-medium | 2 | 4 GB | 30 GB | 10.10.0.10 + **IP công khai tĩnh** | Bộ điều khiển k3s, nhận cổng 80/443 từ Internet chuyển vào Traefik |
| `san-worker-1` | e2-standard-2 | 2 | 8 GB | 40 GB | 10.10.0.11 | 4 service + web (mỗi cái 1 bản), bản phụ PostgreSQL |
| `san-worker-2` | e2-standard-2 | 2 | 8 GB | 40 GB | 10.10.0.12 | Như `san-worker-1` |
| `san-data` | e2-standard-2 | 2 | 8 GB | 30 GB + **ổ dữ liệu 50 GB** | 10.10.0.20 | Bản chính PostgreSQL (4 database), RabbitMQ, Redis, MinIO |

Tổng: 8 vCPU, 28 GB RAM, 190 GB ổ. Đo trên máy dev (26/11/2026): 4 service dùng tổng khoảng 520 MB RAM, PostgreSQL 540 MB, RabbitMQ 185 MB, MinIO 105 MB, nên mỗi máy dùng dưới một phần tư RAM khi demo. RabbitMQ được cấu hình tắt chế độ "chờ bận" của Erlang để không giành CPU trên máy 2 vCPU.

**Mạng:**

- Mạng riêng **VPC** `san-net` (mạng nội bộ ảo trên Google Cloud), dải `10.10.0.0/24`, 4 máy thông nhau hoàn toàn.
- Chỉ `san-master` có IP công khai. 3 máy còn lại ra Internet (tải image, gọi VNPay, GHN, Gmail) qua **Cloud NAT** (cổng ra Internet dùng chung của Google), không ai từ ngoài vào được.
- Tường lửa: từ Internet chỉ mở 80/443 vào `san-master`. SSH đi qua **IAP** (đường SSH qua tài khoản Google, không mở cổng 22 ra Internet).
- Tên miền riêng của chủ đồ án trỏ bản ghi A vào IP công khai tĩnh của `san-master`.

**Giữ chi phí:** đặt cảnh báo ngân sách trong Billing; khi không dùng thì **tắt (stop) 4 máy**, chỉ tốn tiền ổ đĩa và IP tĩnh. Bật lại thì k3s và dữ liệu vẫn còn.

**Chịu lỗi khi demo:** tắt một worker thì sàn vẫn phục vụ từ worker kia, sau khoảng 1,5 phút Kubernetes dựng lại bản bị mất (chờ 30 giây thay vì 5 phút mặc định). Tắt `san-master` thì người ngoài không vào được (cửa vào nằm ở máy này), đây là giới hạn của việc chỉ có 8 vCPU. Tắt `san-data` thì bản phụ PostgreSQL lên thay nhưng RabbitMQ, Redis, MinIO dừng tới khi máy bật lại, dữ liệu không mất. Kịch bản diễn tập và kết quả đo: tài liệu 21, script `infra/k8s/drill/drill.sh`.

## 3. Các bước

Ký hiệu: **[Bạn]** chủ đồ án làm, **[Claude]** viết file, đưa lệnh, kiểm tra kết quả.

### Giai đoạn 1: tạo máy trên Google Cloud (lệnh ở `05-tao-may-google-cloud.md`)

1. **[Bạn]** Tạo tài khoản dùng thử, tạo project, đặt cảnh báo ngân sách.
2. **[Bạn]** Mở Cloud Shell, chạy lệnh tạo mạng, tường lửa, Cloud NAT, IP tĩnh và 4 máy.
3. **[Bạn]** Gắn ổ dữ liệu `/data` trên `san-data`; kiểm tra 4 máy SSH được, ra Internet được.
4. **[Bạn]** Trỏ tên miền vào IP tĩnh của `san-master`.

### Giai đoạn 2: dựng cụm k3s

5. Cài k3s **server** trên `san-master` (tắt Traefik và bộ cân bằng tải mặc định).
6. Cho 3 máy còn lại **tham gia cụm** bằng mã tham gia lấy từ `san-master`.
7. Gắn **nhãn** máy: `san-data` chỉ chạy dữ liệu, 2 worker chạy ứng dụng.
8. Kiểm tra: `kubectl get nodes` thấy đủ 4 máy Ready.

### Giai đoạn 3: thành phần nền

9. Bật **Traefik** (2 bản trên 2 worker) và ServiceLB chỉ mở cổng 80/443 trên `san-master`.
10. Cài **cert-manager** và khai Let's Encrypt.

### Giai đoạn 4: đưa code lên và đóng gói

11. **[Bạn]** Đưa code vào nhánh `main` trên GitHub.
12. **[Tự động, GitHub Actions]** Job `images` trong `.github/workflows/ci.yml`: chỉ chạy khi code vào `main` và đã qua lint, typecheck, test; build song song 5 image (4 service + web) từ đúng code trên Git, đẩy lên `ghcr.io/<chủ repo>/hkshop-<tên>` với 2 tag: 7 ký tự đầu mã commit (k3s chạy tag này) và `main`. Đẩy bằng `GITHUB_TOKEN` của lần chạy, không cần token cá nhân, laptop không phải tải image lên (chủ đồ án chọn ngày 29/11/2026 thay cho build trên laptop qua 4G).
13. Image trên ghcr công khai theo repo công khai (không chứa khóa hay mật khẩu), nên cụm kéo không cần token (kiểm ngày 29/11/2026).

### Giai đoạn 5: dữ liệu (trên `san-data`)

14. Tạo Secret mật khẩu database, MinIO, RabbitMQ.
15. Dựng **PostgreSQL** (4 database và extension `unaccent`, `pg_trgm`), **RabbitMQ**, **Redis**, **MinIO**, dữ liệu dưới `/data`.
16. Kiểm tra từng thành phần sống và kết nối được từ trong cụm.

### Giai đoạn 6: ứng dụng

17. Tạo Secret và ConfigMap cho từng service, giống `.env` trên máy dev. Riêng marketplace-service có thêm `GEMINI_API_KEY` (trợ lý AI, Secret) và `ASSISTANT_MODEL`, `ASSISTANT_FALLBACK_MODEL` (ConfigMap); thiếu khóa thì trợ lý tự ẩn, sàn vẫn chạy.
18. Triển khai 4 service và web, mỗi cái 2 bản chia ra 2 worker; service tự áp migration khi khởi động.
19. Khai **Ingress**: `https://<tên-miền>/` vào web, `/api/user|market|payment|approval/...` vào đúng service; Socket.IO đi qua `/api/market`.
20. Chạy **Job seed** dữ liệu demo.
21. Kiểm tra: mở web bằng tên miền (khóa xanh HTTPS), đăng nhập tài khoản demo, xem trang chủ, Flash Sale, đặt thử một đơn.

### Giai đoạn 7: đối tác thật

22. **[Bạn]** Khai theo tên miền mới (xem `02-tich-hop-doi-tac.md`): VNPay IPN URL, GHN webhook, Google redirect URI.
23. Chạy `pnpm check:integrations` trong cụm để kiểm tra khóa đối tác.
24. Đi trọn một vòng thật: thanh toán VNPay sandbox → shop xác nhận → GHN tạo vận đơn → đổi trạng thái trên trang GHN dev → webhook về sàn → đơn hoàn tất.

### Giai đoạn 8: kiểm thử và diễn tập demo

25. Chạy kịch bản kiểm thử tổng hợp qua tên miền.
26. **Diễn tập chịu lỗi**: đang đặt hàng và chat thì tắt `san-worker-1`; sàn vẫn phục vụ, Kubernetes dựng lại bản bị mất trên `san-worker-2`. Bật lại, cụm tự cân lại.
27. Ghi số liệu (thời gian dựng lại, ảnh chụp màn hình) vào nhật ký để đưa vào báo cáo.

### Giai đoạn 9: vận hành

28. Sao lưu PostgreSQL hằng ngày bằng **CronJob** (`pg_dump` vào `/data/backup`, giữ 7 bản).
29. Cập nhật bản mới: đưa code vào `main` → GitHub Actions tự kiểm tra và build image tag theo mã commit → commit đổi tag trong `kustomization.yaml` → **Argo CD** tự đưa cụm theo `main` (tài liệu 23; thay dần từng bản, không gián đoạn). Trước khi cài Argo CD thì `kubectl apply -k`.
30. Không dùng thì tắt 4 máy để giữ tiền dùng thử; trước buổi demo bật lại và chạy lại Job seed cho Flash Sale có khung giờ mới.

## 4. File sẽ có trong `infra/k8s/`

| File | Nội dung |
| --- | --- |
| `kustomization.yaml` | Gom mọi file, đổi nhãn image một chỗ |
| `namespace.yaml` | Không gian tên `san` cho mọi thành phần |
| `data/*.yaml` | PostgreSQL, RabbitMQ, Redis, MinIO (StatefulSet ghim vào `san-data`), CronJob sao lưu |
| `apps/*.yaml` | Deployment + Service cho 4 service và web, 2 bản, chia đều 2 worker |
| `ingress.yaml` | Đường vào theo tên miền và tiền tố API, HTTPS |
| `jobs/seed-demo.yaml` | Nạp dữ liệu demo |
| `secrets/create-secrets.sh`, `secrets/*.env.example` | Tạo Secret: tự sinh mật khẩu và khóa JWT, đọc khóa bên ngoài từ file `.env` không commit |
| `argocd/` | Argo CD: cụm tự đồng bộ theo `main` (tài liệu 23) |
| `security/` | NetworkPolicy, giới hạn theo IP qua Cloudflare, khóa tường lửa Google Cloud (tài liệu 24) |
| `README.md` | Các bước triển khai lần đầu, cập nhật bản mới, lệnh hay dùng |

Lệnh cài k3s cho từng máy đã ghi trong `04-nhat-ky-trien-khai.md` (giai đoạn 2, 3).

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Hết $300 hoặc hết 90 ngày dùng thử | Đặt cảnh báo ngân sách; tắt máy khi không dùng; nâng cấp tài khoản trả phí nếu cần kéo dài |
| Máy 2 vCPU chậm khi nhiều việc cùng lúc | Đã đo tải thật; không build image trên máy ảo; RabbitMQ tắt chờ bận |
| Tên miền chưa trỏ xong (DNS cần thời gian lan) | Tạm kiểm tra bằng IP qua HTTP; xin chứng chỉ khi tên miền đã trỏ đúng |
| Dữ liệu máy dev khác dữ liệu trên cụm | Cụm dùng database mới và nạp lại dữ liệu demo; không chép database từ máy dev |
| Flash Sale demo hết khung giờ | Chạy lại Job seed trước buổi demo (chỉ thêm khung mới, không tạo trùng) |
