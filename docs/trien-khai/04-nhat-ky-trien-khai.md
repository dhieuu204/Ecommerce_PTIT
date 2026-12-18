# Nhật ký triển khai (DEPLOY-01)

Ghi theo thứ tự thời gian mọi việc đã làm khi triển khai: làm gì, kết quả, lỗi gặp và cách xử lý, quyết định đã chốt. Dùng làm nguồn để viết báo cáo. Cách làm và các bước ở `03-cach-trien-khai.md`.

Mẫu một mục:

```
### dd/mm/yyyy: <việc>
- Làm: ...
- Kết quả: ...
- Lỗi gặp và cách xử lý: ...
- Quyết định: ...
```

## Trước khi triển khai

### 20/11/2026: chốt hạ tầng

- Quyết định: công ty chỉ cho một máy ra Internet, nên dùng 5 máy ảo (`san-gateway` làm cửa ra vào và NAT, `san-master`, 2 worker, `san-data`), tổng 16 vCPU, 32 GB RAM, 210 GB SSD. Chi tiết ở `01-may-ao.md`; đã gửi phiếu xin cấp hạ tầng.
- Quyết định: chỉ chịu lỗi ở tầng ứng dụng (không làm cụm dữ liệu dự phòng 9 máy) để giữ hệ thống đủ đơn giản khi trình bày.

### 26/11/2026: rà soát và hoàn thiện trước khi triển khai

- Làm: rà lại toàn bộ hệ thống. Chạy kiểm tra định dạng, lint, kiểu, build và toàn bộ test.
- Kết quả: 723 test qua (user 64, approval 75, payment 104, marketplace 451, nền tảng chung 29). Kiểm thử tổng hợp qua 4 service: 18/18 bước (mua bán, giao hàng, thông báo, chat, đánh giá, kiểm duyệt, báo cáo), 12/12 bước vòng cộng tác viên.
- Lỗi gặp và cách xử lý: kịch bản kiểm thử tổng hợp còn tìm "túi tote" (dữ liệu cũ trước khi chuyển sang đồ điện tử) → đổi sang sạc nhanh Samsung 25W.
- Làm thêm trước triển khai: trang Tất cả gian hàng (SHP-06), trang shop dạng gian hàng có ảnh bìa (SHP-07), Flash Sale thật theo khung giờ (FLS-01..03), voucher miễn phí vận chuyển của sàn (VCH-04).
- Quyết định: khi chạy trên máy dev dùng GHN thật (phí ship giá GHN); trạng thái giao hàng chờ có tên miền để GHN gọi webhook về.
- Quyết định: triển khai bằng k3s, file Kubernetes viết thuần bằng YAML + Kustomize, image để trên GitHub Container Registry (ghcr.io).
- Mã code mang đi triển khai: commit `01cc8c0` trên nhánh `feat/SRC-02-cai-tien-giong-san`.

### 26/11/2026: chuyển sang Google Cloud

- Quyết định: không chờ máy của công ty, dùng **Google Cloud** tài khoản dùng thử $300 (90 ngày), vùng Singapore `asia-southeast1`, tên miền riêng của chủ đồ án.
- Quyết định: tài khoản dùng thử chỉ cho chạy tối đa 8 vCPU cùng lúc, nên dùng **4 máy, đúng 8 vCPU**: `san-master` (e2-medium, 2 vCPU, 4 GB, kiêm cửa vào Ingress, IP công khai tĩnh), `san-worker-1`, `san-worker-2`, `san-data` (e2-standard-2, 2 vCPU, 8 GB). Bỏ máy `san-gateway` riêng vì trên Google Cloud không bị giới hạn chỉ một máy ra Internet; 3 máy không có IP công khai ra Internet qua Cloud NAT.
- Cơ sở: đo trên máy dev, 4 service dùng tổng khoảng 520 MB RAM, PostgreSQL 540 MB, RabbitMQ 185 MB, MinIO 105 MB; CPU gần 0 khi không có người dùng. RabbitMQ thỉnh thoảng nhảy CPU do chế độ chờ bận của Erlang, sẽ tắt chế độ này trên cụm.
- Quyết định: chủ đồ án tự chạy lệnh, Claude đưa lệnh và kiểm tra kết quả.
- Làm: viết `03-cach-trien-khai.md` (cách làm, các bước) và `05-tao-may-google-cloud.md` (lệnh tạo máy).

## Triển khai

### 26/11/2026: Bước 1. Tài khoản và project Google Cloud

- Làm: đăng ký tài khoản dùng thử Google Cloud (loại cá nhân, xác minh bằng thẻ); tạo project `HK Shop`, Project ID `hk-shop-515908`; tạo cảnh báo ngân sách bằng tiền dùng thử, báo qua email ở các ngưỡng 50%, 90%, 100%.
- Lỗi gặp và cách xử lý: trang Google đã đổi tên mục "Budgets & alerts" thành **Budgets & caps**. Tài khoản thanh toán tính bằng **đồng Việt Nam** (Google đặt theo quốc gia lúc đăng ký, không đổi được), nên ngân sách nhập theo ₫, tương đương $300 tiền dùng thử. Ô "Services" khi tạo ngân sách để trống (theo dõi mọi dịch vụ).

### 26/11/2026: Bước 2. Cloud Shell, chọn project, bật dịch vụ

- Làm: mở Cloud Shell (dòng lệnh chạy trong trình duyệt, có sẵn `gcloud`); đặt project `hk-shop-515908`, vùng `asia-southeast1` (Singapore), khu vực `asia-southeast1-b`; bật Compute Engine API (máy ảo) và Identity-Aware Proxy API (SSH qua tài khoản Google, không mở cổng 22 ra Internet).
- Kết quả: `gcloud config list` đúng project, vùng, khu vực; cả 2 API ở trạng thái bật.
- Lỗi gặp và cách xử lý: lệnh đặt vùng mặc định báo `ERROR: (gcloud.config.set) Retry` vì Compute Engine đang được bật dở cùng lúc; chạy lại lệnh sau khi API bật xong thì được.

### 26/11/2026: Bước 3. Mạng, tường lửa, Cloud NAT, IP công khai

- Làm (Cloud Shell):
  - Mạng riêng (VPC) `san-net`, mạng con `san-subnet` dải `10.10.0.0/24` ở Singapore. Dải nội bộ tự chọn; IP cố định: `san-master` .10, `san-worker-1` .11, `san-worker-2` .12, `san-data` .20.
  - Tường lửa `san-allow-internal`: 4 máy thông nhau (tcp, udp, icmp trong dải `10.10.0.0/24`).
  - Tường lửa `san-allow-iap-ssh`: cổng 22 chỉ từ dải IAP của Google `35.235.240.0/20`, không mở SSH ra Internet.
  - Tường lửa `san-allow-web`: cổng 80, 443 từ mọi nơi, chỉ vào máy có nhãn `san-ingress` (`san-master`).
  - Router `san-router` và Cloud NAT `san-nat`: 3 máy không có IP công khai vẫn ra Internet.
  - IP công khai tĩnh `san-ip`: (xem bằng `gcloud compute addresses describe san-ip`).
- Kết quả: mọi lệnh báo `Created`; không lỗi.
- Ghi chú: không tạo máy `san-gateway` như phương án công ty; vai trò cửa vào gộp vào `san-master`, NAT do Cloud NAT làm, SSH đi qua IAP, giờ do Google đồng bộ.

### 26/11/2026: Bước 4. Tạo 4 máy ảo

- Làm:
  - `san-master` tạo bằng giao diện web (Compute Engine → VM instances → Create instance): e2-medium (2 vCPU, 4 GB), kiểu cấp phát **Standard** (không dùng Spot vì Google có thể tắt máy bất cứ lúc nào), Ubuntu 24.04 LTS x86/64, ổ Balanced 30 GB, nhãn mạng `san-ingress`, mạng `san-net`/`san-subnet`, IP nội bộ cố định 10.10.0.10, IP công khai `san-ip`. Ước tính trên trang tạo máy: khoảng $33/tháng nếu chạy liên tục.
  - 3 máy còn lại tạo bằng lệnh trong Cloud Shell: `san-worker-1`, `san-worker-2` (e2-standard-2, 2 vCPU, 8 GB, ổ 40 GB, IP .11, .12), `san-data` (e2-standard-2, ổ 30 GB + ổ dữ liệu `san-data-disk` 50 GB, giữ lại khi xóa máy, IP .20); không có IP công khai.
- Kết quả: `gcloud compute instances list` có 4 máy RUNNING, đúng IP nội bộ; chỉ `san-master` có IP công khai `<IP san-ip>`.
- Ghi chú: cảnh báo "Disk size larger than image size" là bình thường, Ubuntu tự nới phân vùng gốc ra hết ổ khi khởi động.
- Ghi chú: máy tạo từ ảnh Ubuntu 24.04 LTS của Google nên đã có sẵn hệ điều hành, OpenSSH, công cụ của Google; đồng bộ giờ (chrony trỏ tới máy chủ giờ nội bộ của Google) và không có swap đều là mặc định, không phải cấu hình tay như phương án máy công ty.

### 26/11/2026: Bước 5. Định dạng và gắn ổ dữ liệu trên `san-data`

- Làm: mở cửa sổ SSH của `san-data` bằng nút **SSH** trên trang VM instances (đi qua IAP); định dạng ổ 50 GB kiểu ext4 (`mkfs.ext4`), tạo thư mục `/data`, ghi vào `/etc/fstab` theo UUID với tùy chọn `nofail` để tự gắn khi khởi động, `mount -a`.
- Kết quả: `/dev/sdb` 49G gắn ở `/data`.

### 26/11/2026: Bước 6. Kiểm tra 4 máy

- Làm: từ Cloud Shell SSH lần lượt vào 4 máy (qua IAP), xem dung lượng ổ, thử ra Internet, trạng thái đồng bộ giờ, swap.
- Kết quả: ổ hệ điều hành đã tự nới đủ (master và data 29G, 2 worker 38G); `/data` 49G trên `san-data`; cả 4 máy ra Internet được (HTTP 200, 3 máy không IP công khai đi qua Cloud NAT); đồng bộ giờ `yes`; không có swap.
- Lỗi gặp và cách xử lý: lần đầu chạy nhầm lệnh kiểm tra bên trong máy `san-data` thay vì Cloud Shell, báo `Request had insufficient authentication scopes` (lệnh `gcloud` trong máy ảo dùng quyền hạn chế của máy, không SSH sang máy khác được). Xóa khóa SSH thừa vừa sinh trên `san-data`, chạy lại trong Cloud Shell (dùng quyền tài khoản chủ project) thì được.

### 26/11/2026: Bước 7. Tên miền

- Làm: tên miền của chủ đồ án đã chuyển nameserver sang Cloudflare từ trước, nên thêm bản ghi trên Cloudflare (DNS → Records): loại `A` trỏ vào IP công khai ``<IP san-ip>`` của `san-master`, Proxy status **DNS only** (đám mây xám) để người dùng, VNPay, GHN đi thẳng tới máy và cert-manager tự xin chứng chỉ Let's Encrypt.
- Ghi chú: bản ghi trỏ phải tạo ở nơi đang quản lý DNS của tên miền (ở đây là Cloudflare), Google Cloud không tạo được khi chưa quản lý tên miền đó.

### 26/11/2026: Quyết định về ảnh trên bản công khai

- Bối cảnh: ảnh sản phẩm demo là ảnh chính hãng và một phần ảnh của FPT Shop; banner trang chủ là ảnh quảng cáo mượn của hãng (thư mục `apps/web/public/home/banners-temp`, không commit). Google Cloud không quét ảnh, chỉ xử lý khi có khiếu nại bản quyền.
- Quyết định (chủ đồ án): **giữ banner mượn** trên bản công khai, **chặn máy tìm kiếm lập chỉ mục** để trang không lên Google Search: thêm `apps/web/public/robots.txt` (Disallow toàn bộ), thẻ `<meta name="robots" content="noindex, nofollow">` trong `index.html`, header `X-Robots-Tag: noindex, nofollow` ở `apps/web/nginx.conf`. Tắt máy khi không demo.
- Hệ quả: image web phải build từ máy dev (có thư mục `banners-temp`), không build từ mã trên GitHub.

### 26/11/2026: Giai đoạn 2, bước 8. Cài k3s server trên `san-master`

- Làm: từ Cloud Shell SSH vào `san-master`, cài k3s bằng script chính thức `get.k3s.io` với các tùy chọn: `--node-ip`/`--advertise-address 10.10.0.10` (cụm nói chuyện qua IP nội bộ), `--disable traefik` (dùng Ingress NGINX theo stack đã chốt), `--disable servicelb` (NGINX nghe thẳng cổng 80/443), `--node-taint CriticalAddonsOnly=true:NoExecute` (master không chạy ứng dụng), `--write-kubeconfig-mode 644` (dùng `kubectl` không cần sudo).
- Kết quả: k3s **v1.37.2+k3s1** (kênh stable), containerd 2.3.7; `san-master` Ready vai trò control-plane; `coredns`, `local-path-provisioner` chạy; `helm-install-gateway-api-crd` chờ (Pending) vì master không nhận pod thường, sẽ chạy khi có worker.
- Lỗi gặp và cách xử lý: tên máy trong cụm là tên đầy đủ Google tự đặt (`san-master.asia-southeast1-b.c.hk-shop-515908.internal`), khó đọc khi demo. Gỡ k3s (`k3s-uninstall.sh`) và cài lại với `--node-name san-master`, ghim `INSTALL_K3S_VERSION=v1.37.2+k3s1` để 4 máy cùng phiên bản.

### 26/11/2026: Giai đoạn 2, bước 9. 3 máy tham gia cụm

- Làm: từ Cloud Shell lấy mã tham gia cụm (`/var/lib/rancher/k3s/server/node-token` trên master) vào biến, không in ra màn hình; cài k3s **agent** v1.37.2+k3s1 trên 3 máy với `K3S_URL=https://10.10.0.10:6443`, `--node-name` gọn, `--node-ip` nội bộ. Dán nhãn `hkshop/role=app` cho 2 worker; `san-data` dán nhãn `hkshop/role=data` và đặt taint `hkshop/role=data:NoSchedule` để chỉ thành phần dữ liệu (được cho phép riêng) chạy trên máy này.
- Kết quả: `kubectl get nodes` có 4 máy Ready: `san-master` (control-plane), `san-worker-1`, `san-worker-2` (app), `san-data` (data). Pod `helm-install-gateway-api-crd` chạy xong trên `san-worker-1`.
- Lỗi gặp và cách xử lý: gõ `kubectl` thẳng trong Cloud Shell báo `connection to the server localhost:8080 was refused`, vì Cloud Shell không có cấu hình vào cụm. `kubectl` phải chạy trên `san-master` (cửa sổ SSH của máy, hoặc `gcloud compute ssh san-master --command=...`).

### 26/11/2026: Quyết định cửa vào: Traefik thay Ingress NGINX

- Bối cảnh: kiểm tra trước khi cài thì Ingress NGINX (cửa vào đã chốt trong stack) đã bị Kubernetes cho ngừng phát triển từ tháng 3/2026: không còn bản mới, không còn vá lỗi bảo mật; nhóm Kubernetes khuyên chuyển sang công cụ khác (thông báo trên kubernetes.io ngày 11/11/2025 và tuyên bố ngày 29/01/2026).
- Quyết định (chủ đồ án): dùng **Traefik có sẵn trong k3s**. Chạy 2 bản trên 2 worker (tắt một worker cửa vào vẫn sống); ServiceLB của k3s chỉ mở cổng 80/443 trên `san-master` (gắn nhãn `svccontroller.k3s.cattle.io/enablelb=true`). Web vẫn dùng NGINX bên trong image web để phục vụ file tĩnh và chuyển `/api/...` tới các service; đó là máy chủ web, không phải cửa vào cụm.
- Làm: sửa CLAUDE.md (mục Công nghệ) và `03-cach-trien-khai.md`.
- Tên miền của sàn: **hktech.space** (bản ghi A trên Cloudflare trỏ `<IP san-ip>`, DNS only).

### 26/11/2026: Giai đoạn 3, bước 10. Bật Traefik (lần 1 chạy nhầm chỗ)

- Lỗi gặp và cách xử lý: đoạn lệnh bật Traefik bị chạy trong Cloud Shell thay vì cửa sổ SSH của `san-master`: ghi file cấu hình báo `No such file or directory`, `kubectl` báo `localhost:8080`, script cài k3s cài nhầm vào Cloud Shell rồi không khởi động được (Cloud Shell không chạy systemd). Cụm không bị ảnh hưởng. Khởi động lại Cloud Shell (Restart) để dọn file thừa, chạy lại trong cửa sổ SSH của `san-master` (kiểm tra `hostname` trước). Từ đây mỗi đoạn lệnh ghi rõ chạy ở Cloud Shell hay trên máy nào.
- Làm (lần 2, trong cửa sổ SSH của `san-master`): ghi file `/var/lib/rancher/k3s/server/manifests/traefik-config.yaml` (HelmChartConfig: Traefik 2 bản, chỉ chạy trên máy nhãn `hkshop/role=app`, mỗi máy một bản); gắn nhãn `svccontroller.k3s.cattle.io/enablelb=true` cho `san-master` để ServiceLB chỉ mở cổng 80/443 trên master; chạy lại script cài k3s với cùng tùy chọn nhưng bỏ `--disable traefik --disable servicelb` (không xóa cụm, chỉ cập nhật tùy chọn và khởi động lại k3s).
- Kết quả: 2 pod `traefik` Running trên `san-worker-1` và `san-worker-2`; `svclb-traefik` Running trên `san-master`; service `traefik` kiểu LoadBalancer có EXTERNAL-IP 10.10.0.10. Gọi `http://10.10.0.10/` trong cụm và `http://hktech.space/` từ Internet đều ra 404 của Traefik (đã thông đường, chưa khai trang). Pod cài đặt `helm-install-traefik` khởi động lại 2 lần trước khi xong vì chờ bộ định nghĩa (CRD) cài trước, bình thường.
- Tên miền: ban đầu `hktech.space` phân giải ra IP của Cloudflare (bản ghi đang bật Proxied, đám mây cam); chuyển sang DNS only thì phân giải đúng `<IP san-ip>`. Để Cloudflare ở chế độ DNS only trong lúc dựng (đỡ cấu hình HTTPS hai đầu, webhook VNPay/GHN không bị lớp chống bot chặn, dễ tìm lỗi); bật Proxied sau nếu cần.

### 26/11/2026: Kế hoạch dùng Cloudflare (làm sau khi sàn chạy ổn)

- Quyết định (chủ đồ án): dùng Cloudflare phía trước sàn. Không bắt buộc để sàn chạy, nhưng có lợi: lưu đệm ảnh và file web ở máy chủ Cloudflare tại Việt Nam (máy chủ sàn đặt ở Singapore), giấu IP thật của `san-master`, chống tấn công từ chối dịch vụ.
- Cách làm: Cloudflare (đám mây cam) → HTTPS → `san-master`; SSL mode **Full (strict)**, chứng chỉ trên cụm vẫn do cert-manager xin từ Let's Encrypt; chuyển cert-manager sang chứng minh tên miền qua DNS của Cloudflare (DNS-01, API token lưu trong Secret); thêm luật bỏ qua chống bot cho đường webhook VNPay, GHN.
- Thứ tự: dựng và kiểm tra cụm với Cloudflare ở chế độ DNS only (đám mây xám) trước để dễ tìm lỗi, bật Cloudflare sau.

### 26/11/2026: Giai đoạn 3, bước 11. cert-manager

- Làm (cửa sổ SSH `san-master`): đặt file HelmChart `cert-manager` (kho `https://charts.jetstack.io`, cài kèm CRD, namespace `cert-manager`) vào thư mục tự triển khai của k3s `/var/lib/rancher/k3s/server/manifests/`; tạo ClusterIssuer `letsencrypt` (máy chủ ACME chính thức của Let's Encrypt, chứng minh tên miền bằng HTTP-01 qua Traefik, khóa tài khoản lưu ở Secret `letsencrypt-account`).
- Kết quả: cert-manager **v1.21.3**, 3 pod (controller, cainjector, webhook) Running trên 2 worker; ClusterIssuer `letsencrypt` READY True. Chưa xin chứng chỉ thật: chứng chỉ cho `hktech.space` được xin tự động khi khai Ingress của web (giai đoạn 6).
- Ghi chú trình bày: cert-manager là "certbot dành cho Kubernetes": tự xin, cất chứng chỉ vào Secret cho cả cụm dùng, tự gia hạn. Không dùng certbot trên một máy vì Traefik chạy 2 bản trên 2 worker, chứng chỉ phải ở chỗ cả cụm đọc được.

### 26/11/2026: Giai đoạn 4 (đang dở). Đóng gói image

- Làm: build 5 image trên máy dev từ commit `6cfad7d` (web phải build ở máy dev vì có thư mục `banners-temp`): `ghcr.io/dhieuu204/hkshop-{user,marketplace,payment,approval}-service` và `ghcr.io/dhieuu204/hkshop-web`, tag `6cfad7d`.
- Kết quả: image service khoảng 1,2 GB mỗi cái, image web khoảng 80 MB. Chưa đẩy lên ghcr.
- Việc còn lại: chủ đồ án tạo 2 token GitHub (một quyền `write:packages` để đẩy image từ máy dev, một quyền `read:packages` để cụm kéo image), `docker login ghcr.io` trên máy dev; token không gửi qua chat. Cân nhắc giảm kích thước image trước khi đẩy (`06-y-tuong-mo-rong.md` mục 1).

### 26/11/2026: Tạm tắt 4 máy

- Làm: Compute Engine → VM instances → chọn 4 máy → **Stop** (không tích "Skip graceful shutdown", để Ubuntu dừng k3s và ghi dữ liệu xuống ổ rồi mới tắt). Lệnh tương đương: `gcloud compute instances stop san-worker-1 san-worker-2 san-data san-master --zone=asia-southeast1-b`.
- Lý do: tiết kiệm tiền dùng thử trong lúc chưa làm tiếp. Khi tắt chỉ còn tính ổ đĩa (khoảng 190 GB) và IP tĩnh, ước tính khoảng 1 USD/ngày so với 6–7 USD/ngày khi chạy. Không xóa ổ, không trả IP tĩnh (giữ bản ghi DNS `hktech.space`).
- Bật lại: `gcloud compute instances start san-master` trước, rồi `san-data san-worker-1 san-worker-2`; khoảng 2 phút sau chạy `kubectl get nodes` trên `san-master`, đủ 4 máy Ready là tiếp tục được.
- Các ý tưởng trao đổi trong lúc chờ (thử tải và HPA, nhớ phí GHN, giảm image, phát hiện giao dịch bất thường, tính năng khác, hạ tầng đầy đủ cho báo cáo) ghi ở `06-y-tuong-mo-rong.md`.

### 29/11/2026: Giai đoạn 4. Giảm dung lượng image service

- Bối cảnh: image service khoảng 1,2 GB (giải nén), vì Dockerfile một giai đoạn giữ cả thư viện chỉ dùng lúc build (TypeScript, Nest CLI, Jest, ESLint…), mã nguồn, kho tạm của pnpm (khoảng 157 MB) và bộ nhớ đệm (khoảng 58 MB). Image to làm chậm việc đẩy lên ghcr và việc worker kéo image khi tăng bản (HPA) hay khi một worker chết.
- Làm: `services/Dockerfile` thành 3 giai đoạn: build (như cũ, kho tạm pnpm để ở bộ nhớ đệm của BuildKit), prod (`pnpm deploy --prod --legacy` tạo thư mục độc lập chỉ gồm service và thư viện production, chép `dist`, `generated`; bỏ `@prisma/client` vì client sinh ra đã tự đủ, bỏ TypeScript và mã nguồn), runtime (`node:22-alpine` + thư mục đó, chạy bằng người dùng `node`, không có pnpm). Chuyển `prisma` (CLI) sang thư viện chạy thật ở 4 service để vẫn tự áp migration khi khởi động. `.dockerignore` bỏ thêm `eval-results`.
- Kết quả (tag thử trên máy dev):

| Service | Giải nén: cũ → mới | Nén (dung lượng tải): cũ → mới |
| --- | --- | --- |
| user | 1,2 GB → 545 MB | 264 → 117 MB |
| payment | 1,26 GB → 618 MB | 273 → 126 MB |
| approval | 1,2 GB → 544 MB | 263 → 117 MB |
| marketplace | 1,26 GB → 639 MB | 276 → 134 MB |

- Kiểm tra: mỗi image áp đủ migration vào database trống, khởi động và trả `/docs` HTTP 200; image marketplace có đủ `seed/` (ảnh demo) và `dist/scripts` cho job nạp dữ liệu demo.
- Còn có thể giảm thêm khoảng 120 MB giải nén nếu chuyển việc áp migration sang Job riêng của k8s (bỏ Prisma CLI khỏi image chạy); chưa làm vì thêm một thành phần phải giải thích.

### 29/11/2026: Quyết định build image bằng CI (GitHub Actions)

- Bối cảnh: đẩy 5 image từ laptop qua 4G tốn khoảng 400–550 MB mỗi lần; image build trên laptop có thể lẫn code chưa commit, không đảm bảo đã qua test.
- Quyết định (chủ đồ án): build và đẩy image bằng **GitHub Actions**, cách làm chuẩn của dự án thật: code vào `main`, qua lint, typecheck, test thì mới đóng gói; tag là mã commit nên truy ngược được image nào từ code nào.
- Làm: thêm job `images` vào `.github/workflows/ci.yml` (cần job `check` qua trước; chỉ chạy khi push vào `main`; matrix 5 image; `docker/build-push-action` có bộ nhớ đệm của GitHub; nhãn `org.opencontainers.image.source` gắn package với repo). Laptop chỉ `git push` (vài MB).
- Hệ quả: không cần token đẩy image trên laptop nữa (bỏ việc "token 1 quyền `write:packages`" trong kế hoạch cũ); vẫn cần token chỉ đọc cho cụm. Web build từ Git không có thư mục banner mượn (`banners-temp`, không commit) nên dùng banner HK Shop; đưa banner mượn lên MinIO là việc làm sau.

### 29/11/2026: Giai đoạn 4 xong. CI build image lần đầu

- Làm: đẩy 3 commit lên `main` (trợ lý AI, giảm dung lượng image, job `images`). GitHub Actions chạy lần đầu cho commit `1f3d636`.
- Kết quả: job `check` (format, lint, build, typecheck, test với PostgreSQL thật) qua trong 216 giây; 5 job build image chạy song song, mỗi image 83–150 giây, đã đẩy lên `ghcr.io/dhieuu204/hkshop-{user,marketplace,payment,approval}-service` và `hkshop-web` với tag `1f3d636` và `main`.
- Image công khai theo repo công khai (kiểm bằng cách kéo manifest không đăng nhập: HTTP 200), nên cụm kéo không cần token; bỏ bước tạo token GitHub. Image không chứa khóa hay mật khẩu.

### 29/11/2026: Giai đoạn 5–6. Viết file Kubernetes

- Làm: `infra/k8s/` (Kustomize, YAML thuần): dữ liệu ghim vào `san-data` lưu ở `/data` (PostgreSQL 16 với script tạo 4 database đọc mật khẩu từ Secret, RabbitMQ tắt chờ bận, Redis, MinIO, CronJob sao lưu 3 giờ sáng giữ 7 ngày); 4 service và web mỗi cái 2 bản chia 2 worker, kiểm tra sống bằng `/health`, giới hạn RAM, chuỗi kết nối database/RabbitMQ ghép từ Secret; Ingress `hktech.space` qua Traefik + cert-manager, `/san-public/` vào MinIO, HTTP chuyển HTTPS; Job nạp dữ liệu demo; script `secrets/tao-secret.sh` tự sinh mật khẩu và khóa ký JWT trên `san-master`.
- Kiểm tra trên máy dev: `kubectl kustomize infra/k8s` ghép đủ 24 đối tượng, đúng tag image.

### 30/11/2026: Bật lại 4 máy, kiểm cụm trước khi triển khai

- Làm: bật `san-master` trước rồi 3 máy còn lại; vào `san-master` bằng nút SSH trên trang VM instances (hoặc `gcloud compute ssh san-master --zone=asia-southeast1-b --tunnel-through-iap` từ Cloud Shell).
- Kết quả: 4 máy `Ready` (k3s v1.37.2+k3s1); Traefik 2 bản và `svclb-traefik` Running; cert-manager 3 pod Running; ClusterIssuer `letsencrypt` READY True; `coredns`, `metrics-server`, `local-path-provisioner` Running. Số lần khởi động lại của các pod tăng 1, đúng như sau khi tắt máy.
- Ghi chú trình bày:
  - `hostname` in tên đầy đủ do Google đặt (`san-master.asia-southeast1-b.c.hk-shop-515908.internal`), còn tên máy trong cụm là `san-master` (đã đặt bằng `--node-name` ở bước 8).
  - Cột ROLES của `kubectl get nodes` chỉ hiện `control-plane` cho master, các máy khác `<none>`: k3s chỉ gắn nhãn vai trò cho máy chủ. Pod được xếp lên máy nào là theo nhãn riêng `hkshop/role=app|data`; muốn cột ROLES dễ nhìn khi demo thì gắn thêm `node-role.kubernetes.io/worker=` và `node-role.kubernetes.io/data=`.
  - Không SSH kiểu `ssh root@<IP>`: tường lửa chỉ cho cổng 22 từ dải IAP của Google (35.235.240.0/20), Google tắt đăng nhập root, máy chưa có khóa SSH của laptop. Muốn dùng terminal trên laptop thì cài gcloud CLI và dùng `gcloud compute ssh … --tunnel-through-iap`, không mở cổng 22 ra Internet.

### 30/11/2026: Cân nhắc GKE (Kubernetes do Google quản lý)

- Bối cảnh: chủ đồ án thấy mục Kubernetes Engine trên Google Cloud.
- Quyết định: giữ k3s tự dựng cho buổi demo. Cụm đã dựng xong tới bước triển khai; tự dựng giúp trình bày được từng thành phần (máy điều khiển, máy chạy ứng dụng, cửa vào, chứng chỉ, ổ dữ liệu). GKE (Google lo máy điều khiển, tự thay máy hỏng, tự thêm bớt máy, vá bảo mật; tính thêm tiền bộ cân bằng tải, ổ đĩa, vẫn trong giới hạn 8 vCPU của tài khoản dùng thử) đưa vào mục "Hướng mở rộng khi chạy thật" của báo cáo; file Kubernetes của đồ án dùng lại được phần lớn.

### 30/11/2026: Rủi ro mật khẩu tài khoản demo trên bản công khai

- Phát hiện khi kiểm việc để repo và image công khai: lịch sử Git sạch (không có khóa, không có file `.env`), image không chứa bí mật, nhưng mật khẩu tài khoản demo `demo12345` ghi thẳng trong `packages/shared/src/demo.ts`. Trên `hktech.space`, ai đọc repo cũng đăng nhập được `admin@example.com` với toàn quyền quản trị.
- Đề xuất (chờ chủ đồ án duyệt): script nạp dữ liệu demo đọc mật khẩu từ biến `DEMO_PASSWORD` nếu có (không có thì vẫn `demo12345` khi chạy local); khi triển khai, chủ đồ án tự đặt mật khẩu riêng trong `user-service.env` trên `san-master`.

### 30/11/2026: Đổi tên script tạo Secret

- Đổi `infra/k8s/secrets/tao-secret.sh` thành `create-secrets.sh` cho đồng bộ quy ước tên trong code bằng tiếng Anh (các script khác: `gen-jwt-key.mjs`, `e2e.mjs`). Nội dung không đổi.

### 30/11/2026: Giai đoạn 6, bước 16. Tạo Secret (lỗi lần 1)

- Làm: tạo 3 file khóa ngoài trên `san-master` bằng một đoạn lệnh dựng sẵn từ `.env` trên laptop (khóa không đi qua chat), rồi chạy `create-secrets.sh`.
- Lỗi gặp và cách xử lý: Secret `postgres`, `rabbitmq`, `minio` tạo được; Secret của service báo `from-env-file cannot be combined with from-file or from-literal`, vì kubectl không cho trộn đọc file env với khóa JWT sinh thêm. Sửa script: đọc từng dòng `KEY=giá trị` thành `--from-literal` (giữ dấu cách, dấu `=`, giá trị trống; bỏ dòng trống, chú thích, ký tự xuống dòng kiểu Windows); thử trước trên máy dev bằng `kubectl` giả.
- Sự cố bảo mật: kết quả lệnh tạo file khóa bị dán vào chat nên coi như lộ; đổi mật khẩu ứng dụng Gmail sớm, các khóa môi trường thử (VNPay sandbox, GHN dev, Gemini) đổi sau buổi demo. Từ đây chỉ dán kết quả lệnh in tên và trạng thái.

### 30/11/2026: Giai đoạn 6, bước 16. Tạo Secret xong; tạm dừng

- Kết quả: sau khi sửa script, đủ 6 Secret trong không gian tên `san`: `postgres` (5 khóa), `rabbitmq` (2), `minio` (2), `user-service` (5, gồm khóa ký JWT tự sinh), `payment-service` (4), `marketplace-service` (7).
- Tạm dừng, tắt 4 máy. Secret lưu trong cụm (cơ sở dữ liệu của k3s trên `san-master`) nên tắt máy không mất.
- Làm tiếp: bật máy (`san-master` trước), `cd ~/hkshop && git pull && kubectl apply -k infra/k8s`, theo dõi `kubectl -n san get pods -o wide -w`; rồi nạp dữ liệu demo, kiểm tra HTTPS `hktech.space`.
- Chờ chủ đồ án: có đặt mật khẩu tài khoản demo riêng cho bản công khai không (biến `DEMO_PASSWORD`); đổi mật khẩu ứng dụng Gmail đã lộ trong chat.

### 01/12/2026: Giai đoạn 6. Triển khai lần đầu lên cụm (RabbitMQ lỗi lần 1)

- Làm: bật lại 4 máy; trên `san-master` chạy `kubectl apply -k infra/k8s`, theo dõi `kubectl -n san get pods -o wide -w`.
- Kết quả: đủ 14 pod được xếp đúng máy (dữ liệu ở `san-data`; mỗi service và web có 1 bản trên mỗi worker). PostgreSQL, Redis, MinIO, web, 4 service đều `1/1 Running` trong khoảng 47 giây. Pod tạm `cm-acme-http-solver` (trả lời câu hỏi xác minh tên miền của Let's Encrypt) chạy xong và tự xóa.
- Lỗi: `rabbitmq-0` không bao giờ Ready, cứ khoảng 70 giây lại `Error` rồi `CrashLoopBackOff`.
- Nguyên nhân (dựng lại được trên Docker ở máy dev, ra lỗi `epmd_error,"rabbitmq",address`): StatefulSet luôn đặt hostname của pod là tên pod `rabbitmq-0`, dòng `hostname: rabbitmq` trong file bị bỏ qua. `RABBITMQ_NODENAME=rabbit@rabbitmq` nên trỏ sang IP của Service `rabbitmq` (chỉ mở cổng 5672) thay vì chính pod, RabbitMQ không nói chuyện được với epmd (trình quản lý tên nút của Erlang) và thoát.
- Sửa: bỏ `hostname`, đặt `RABBITMQ_NODENAME=rabbit@rabbitmq-0`. Thử trên Docker với hostname `rabbitmq-0`: khởi động được, khởi động lại vẫn đọc đúng thư mục dữ liệu cũ.
- Ghi chú trình bày: RabbitMQ chết mà 4 service vẫn `Running` vì chúng tự nối lại mỗi 5 giây, sự kiện chờ trong bảng outbox. `kubectl kustomize` chỉ kiểm cú pháp, không bắt được loại lỗi này.
- Warning `missing last-applied-configuration` của `namespace/san`: vô hại, do không gian tên được `create-secrets.sh` tạo bằng `kubectl create` trước đó; `apply` tự bổ sung.
- Còn phải kiểm: `marketplace-service` có một pod khởi động lại 1 lần lúc đầu (nghi hai bản cùng áp migration, một bản chờ khóa quá lâu); `/data` trên `san-data` đã gắn ổ riêng chưa; chứng chỉ HTTPS.

### 01/12/2026: Mật khẩu tài khoản demo riêng cho bản công khai

- Quyết định (chủ đồ án): đặt mật khẩu riêng, không dùng `demo12345` trên `hktech.space`.
- Làm: script nạp tài khoản demo đọc biến `DEMO_PASSWORD`; khi `NODE_ENV=production` mà thiếu, hoặc đặt lại đúng `demo12345`, thì dừng trước khi ghi database (không in mật khẩu riêng ra log). Job `seed-demo` lấy mật khẩu từ Secret `demo-account`, tạo tay trên `san-master`, không có Secret thì Job không chạy. Để Secret riêng thay vì `user-service.env` để service đang chạy không giữ mật khẩu này.
- Kiểm tra: user-service 69 test qua; chạy thử script ở chế độ production không có mật khẩu thì báo lỗi và thoát mã 1. Cần image mới của user-service trước khi nạp dữ liệu.

### 01/12/2026: Giai đoạn 6. RabbitMQ chạy được, đủ 14 pod Ready

- Làm: trên `san-master` `git pull`, `kubectl apply -k infra/k8s`, rồi `kubectl -n san delete pod rabbitmq-0` (StatefulSet không tự thay pod đang lỗi bằng cấu hình mới).
- Kết quả: `rabbitmq-0` `1/1 Running`, 0 lần khởi động lại sau 60 giây; cả 14 pod Ready. 4 service không phải khởi động lại khi RabbitMQ hồi phục.
- Còn phải kiểm: service đã nối vào RabbitMQ (danh sách hàng đợi), nguyên nhân pod `marketplace-service` khởi động lại 1 lần, chứng chỉ HTTPS, ổ `/data` trên `san-data`.

### 01/12/2026: Image mới cho Job nạp dữ liệu demo

- CI cho commit `40e9fcd` xanh, image đã có trên ghcr. Đổi tag trong `infra/k8s/jobs` sang `40e9fcd`.
- Ứng dụng đang chạy giữ tag `1f3d636`: từ đó tới `40e9fcd` chỉ đổi script nạp dữ liệu demo, code chạy của service không đổi nên không cần khởi động lại.

### 01/12/2026: Giai đoạn 6. HTTPS chạy; nguyên nhân pod marketplace khởi động lại

- Kết quả: chứng chỉ `hktech-space-tls` READY True; `curl -sI https://hktech.space` trả `HTTP/2 200`.
- Pod `marketplace-service` khởi động lại 1 lần: log lần chạy trước báo PostgreSQL phát hiện deadlock (`deadlock.c`, `DeadLockReport`), không phải do chờ khóa migration như nghi ban đầu.
- Suy luận từ code (chưa có dòng log chỉ thẳng hàm gây lỗi): hai bản cùng khởi động trên database trống, cùng tạo hàng đợi pg-boss lần đầu. `boss.createQueue` (pg-boss 10.4.2) tạo bảng con và khóa ngoại nhưng không giữ khóa tư vấn như lúc tạo schema, trong khi bản kia đã bắt đầu đọc hàng đợi; `JobService.onApplicationBootstrap` không bắt lỗi này nên tiến trình thoát. Kubernetes khởi động lại pod và lần sau chạy được.
- Mức độ: pod tự phục hồi sau một lần khởi động lại. Hàng đợi đã có thì `createQueue` không làm gì, nên chỉ có thể gặp lại khi thêm job mới hoặc dựng database mới. Đề xuất thử lại vài lần khi gặp mã lỗi 40P01 ở `packages/nest-common` (gói dùng chung 4 service, chờ chủ đồ án duyệt).

### 01/12/2026: Banner trang chủ trên bản công khai (ADM-03)

- Bối cảnh: `hktech.space` không có banner mượn vì thư mục `banners-temp` không nằm trong Git, image web do CI build không có.
- Các cách đã cân nhắc: commit ảnh vào Git (ảnh mượn nằm công khai trong lịch sử); build web từ laptop (tốn 4G, cần token, CI ghi đè); thêm đường Ingress tới MinIO rồi chép ảnh bằng lệnh.
- Quyết định (chủ đồ án): làm **trang admin quản lý banner** (`/quan-tri/banner`, quyền `SYSTEM`), ảnh tải lên qua marketplace-service vào MinIO. Thêm 1 bảng `banners`. Bỏ việc đọc `banners-temp` trong code web.
- Cũng dùng làm lần thử đầu tiên việc cập nhật bản mới trên cụm (migration tự chạy khi pod mới khởi động, pod thay dần).

### 01/12/2026: Chuẩn bị cập nhật bản mới lần đầu (tag `26e0edf`)

- CI cho commit `26e0edf` (banner, ADM-03) xanh, đủ 5 image trên ghcr. Đổi `newTag` của 5 image trong `infra/k8s/kustomization.yaml` từ `1f3d636` sang `26e0edf`.
- Job `seed-demo` giữ tag `40e9fcd` (code nạp dữ liệu demo không đổi; Job đã tạo thì không sửa image được).
- Dự kiến khi `kubectl apply`: mỗi Deployment 2 bản, Kubernetes dựng thêm 1 pod mới, đợi Ready rồi mới bỏ 1 pod cũ (mặc định với 2 bản), nên web không gián đoạn. Pod marketplace mới tự áp migration `add_banners` trước khi chạy.

### 01/12/2026: Rà lại bản production, sửa đợt 1

- Bối cảnh: chủ đồ án yêu cầu rà kỹ chỗ viết cứng và lỗi khi lên production. Kết quả rà và quyết định: `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md` (nguyên tắc: nội dung và cách vận hành do người dùng đặt trên web).
- Lỗi vận hành phát hiện và cách sửa (thử bằng image production trong Docker với database tạm):

| Lỗi | Trước | Sau |
| --- | --- | --- |
| Service không xử lý SIGTERM | Bị giết sau 30 giây, mã 137 | Thoát trong 0–1 giây, mã 0, kể cả khi còn khách nối chat |
| Thiếu khóa VNPay/GHN/MinIO | Âm thầm chạy mô phỏng | Service không khởi động, Kubernetes giữ bản cũ |
| Hai bản cùng khởi động trên database trống | Deadlock làm một pod chết (gặp ngày 01/12) | Dựng lại: PostgreSQL ghi 7 lần deadlock trong 4 vòng, cả hai bản đều chạy tiếp |
| File JS chính | 867 KB không nén | 276 KB nhờ gzip |
| Tài liệu API | Ai cũng xem được | Tắt, bật bằng `SWAGGER_ENABLED` |
| index.html | Trình duyệt tự giữ, dễ trỏ file cũ | `no-cache`; thiếu file thì web tự tải lại một lần; có trang lỗi tiếng Việt |

- Cũng sửa: nhãn "Môi trường thử" cho VNPay sandbox và GHN dev; con số chính sách trên web lấy từ cấu hình; giới hạn số mã email mỗi giờ; header bảo vệ; IP khách.
- Ghi chú trình bày: bẫy khi tắt êm là websocket. Cổng HTTP chờ mọi kết nối đóng mới tắt, kết nối chat không tự đóng nên phải ngắt trước (`test/shutdown.e2e.spec.ts` bắt đúng lỗi này).
- Chưa làm: chặn theo IP, làm cùng Cloudflare vì ServiceLB của k3s có thể che IP khách.

### 01/12/2026: Đổi tag sang `6e50f2f` (đợt 1 và banner)

- CI cho `6e50f2f` xanh, đủ 5 image. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `26e0edf` sang `6e50f2f`. Cụm đang chạy `1f3d636` nên lần cập nhật tới gồm cả banner (ADM-03) và đợt 1.
- Trước khi `kubectl apply`: kiểm Secret `payment-service`, `marketplace-service`, `minio` có đủ khóa (bản mới thiếu khóa thì không khởi động) và sao lưu database.

### 01/12/2026: Đổi tag sang `f6d2b76` (đợt 2: trang chủ dạng khối, trang nội dung, thông tin sàn)

- CI cho `f6d2b76` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `6e50f2f` sang `f6d2b76`.
- Lần cập nhật tới gồm cả banner, đợt 1 và đợt 2; pod marketplace mới tự áp 2 migration (`add_banners`, `add_site_content`, chỉ thêm bảng) và tự tạo nội dung trang chủ mặc định một lần.
- Vẫn phải kiểm Secret và sao lưu database trước khi `kubectl apply` (mục 6e50f2f ở trên).

### 01/12/2026: Đổi tag sang `55444d6` (đợt 3: thương hiệu, thông số, bộ lọc)

- CI cho `55444d6` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `f6d2b76` sang `55444d6`. Cụm chưa chạy bản nào sau `1f3d636`, nên lần cập nhật tới gồm banner và đợt 1, 2, 3.
- Pod marketplace mới tự áp thêm migration `add_brands_specs` (chỉ thêm bảng và cột) rồi chuyển dữ liệu một lần: tạo thương hiệu, chép thông số từ mô tả sang cột riêng, gắn thương hiệu. Log có dòng "Chuyển dữ liệu danh mục". Thử trên bản sao dữ liệu dev: 204 sản phẩm hết 0,5 giây, mô tả giữ nguyên.
- Máy Google Cloud đang tắt để tiết kiệm (chủ đồ án báo); bật lại thì sao lưu database trước khi `kubectl apply`.

### 01/12/2026: Đổi tag sang `1a2edc4` (đợt 4: công cụ người bán)

- CI cho `1a2edc4` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `55444d6` sang `1a2edc4`. Cụm vẫn chưa chạy bản nào sau `1f3d636`, nên lần cập nhật tới gồm banner và đợt 1 đến 4.
- Migration mới tự áp khi pod khởi động, chỉ thêm bảng và cột: marketplace `add_seller_tools`, payment `add_shop_shipping_discount`.
- Phần phí ship shop chịu (SHP-10) tính ở marketplace, trừ tiền ở payment. Nên để `payment-service` cập nhật xong rồi mới cho shop bật miễn phí ship, vì payment bản cũ không biết trường này.

### 01/12/2026: Đổi tag sang `75f60cb` (đợt 5: công cụ người mua)

- CI cho `75f60cb` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `1a2edc4` sang `75f60cb`. Cụm vẫn chưa chạy bản nào sau `1f3d636`, nên lần cập nhật tới gồm banner và đợt 1 đến 5.
- Migration mới tự áp khi pod khởi động, chỉ thêm bảng, cột và giá trị mới: user `add_avatar_email_change`, marketplace `add_buyer_tools` (bảng `saved_vouchers`, `buyer_profiles`, cột `shop_orders.buyer_note`). Đã thử trên bản sao dữ liệu dev: chạy liền các migration đợt 2 đến 5 không lỗi.
- Checkout giờ chỉ tự áp voucher đã lưu trong kho. Sau khi cập nhật, chạy lại seed demo để kết thúc 10 mã cũ, tạo bộ mã mới và lưu sẵn 4 mã cho người mua demo.
- user-service kiểm ảnh đại diện theo `PUBLIC_FILE_URL` (đã có trong ConfigMap `app-config`), không cần thêm khóa Secret.

### 01/12/2026: Đổi tag sang `7a22b48` (đợt 6: công cụ quản trị)

- CI cho `7a22b48` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `75f60cb` sang `7a22b48`. Cụm vẫn chưa chạy bản nào sau `1f3d636`, nên lần cập nhật tới gồm banner và cả 6 đợt.
- Migration mới tự áp khi pod khởi động: marketplace `add_admin_tools`, approval `add_review_moderation`. Đã thử cả hai trên bản sao dữ liệu dev, chạy 4 service với sự kiện thật qua RabbitMQ.
- Khác các đợt trước: `add_admin_tools` đổi kiểu cột `returns.reason` và thêm cột bắt buộc `reason_label`. Trong lúc thay pod, pod marketplace bản cũ không tạo được yêu cầu trả hàng (vài chục giây). Quay lại image cũ thì chức năng này cũng hỏng, phải khôi phục database từ bản sao lưu.
- approval-service bản mới gọi `GET /reasons` và `/admin/products` của marketplace, nên để marketplace cập nhật xong trước hoặc cùng lúc.
- Không có khóa Secret mới. `MARKETPLACE_API_URL` và `USER_API_URL` đã có trong ConfigMap `app-config`.

### 03/12/2026: Đổi tag sang `dc9c5c9` (rà soát trải nghiệm, tài liệu 19)

- CI cho `dc9c5c9` xanh, đủ 5 image trên ghcr. Đổi `newTag` trong `infra/k8s/kustomization.yaml` từ `7a22b48` sang `dc9c5c9`. Lần cập nhật tới gồm banner, cả 6 đợt và đợt rà soát giao diện (bộ lọc cột trái, tên trợ lý do admin đặt, người bán tìm đơn theo tên).
- Đổi luôn tag của Job nạp dữ liệu demo (`infra/k8s/jobs/kustomization.yaml`) từ `40e9fcd` sang `dc9c5c9`: image cũ chưa có bộ voucher mới của đợt 5 và Flash Sale theo khung giờ hiện tại, chạy lại seed bằng image cũ sẽ không ra mã mới.
- Không có migration mới so với `7a22b48`, không có khóa Secret mới. Tên trợ lý lưu trong bảng `site_contents` có sẵn.

### 04/12/2026: Đổi tag sang `cb3c389` (thử tải Flash Sale, tài liệu 20)

- CI cho `cb3c389` xanh, đủ 5 image. Đổi `newTag` từ `dc9c5c9` sang `cb3c389` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`.
- Mới trong `kubectl apply -k infra/k8s`: `apps/autoscaling.yaml` (HPA marketplace 2 → 4 bản theo CPU 60%, PDB mỗi service). Deployment marketplace-service bỏ dòng `replicas`: lần apply đầu Kubernetes có thể hạ còn 1 bản vài giây rồi HPA nâng lại 2.
- Apply riêng, sau khi cụm lên bản mới: bộ theo dõi `infra/k8s/monitoring` (chạy `setup.sh` trước để tạo Secret và tài khoản database chỉ đọc), Job chuẩn bị thử tải `infra/k8s/load-test`. Các bước ở `load-test/README.md`.
- Thay đổi code đáng chú ý: giao dịch đặt hàng giành suất (tồn, suất Flash, voucher, số đã bán) ở cuối và đọc cấu hình trước khi mở giao dịch; nghiệp vụ không đổi. Không có migration mới, không có khóa Secret mới cho sàn.

### 04/12/2026: PostgreSQL 2 bản (CloudNativePG) và diễn tập sự cố (tài liệu 21), chưa apply

- Chủ đồ án duyệt: PostgreSQL chạy 2 bản bằng CloudNativePG 1.30.2 (bản chính `san-data`, bản phụ `san-worker-1`, sao chép đồng bộ); 4 kịch bản diễn tập; pod ứng dụng dựng lại sau 30 giây khi máy chết; ô outbox Grafana đếm 4 service. Image không đổi (vẫn `cb3c389`): chỉ đổi file trong `infra/k8s`, `load-test/`.
- Đổi địa chỉ database ở mọi nơi từ `postgres` sang `pg-rw`. `data/postgres.yaml` (bản cũ) ra khỏi `kustomization.yaml` nhưng `postgres-0` vẫn chạy để chép dữ liệu và quay lui.
- **Thứ tự khi cụm bật lại** (các bước ở `infra/k8s/README.md`, mục Chuyển cụm đang chạy sang PostgreSQL 2 bản): (1) ở commit `52d1f27` apply bản `cb3c389` trên PostgreSQL cũ, nạp lại dữ liệu demo, kiểm web; (2) sao lưu, `git checkout main && git pull`, cài operator, `bash infra/k8s/data/pg-ha.sh migrate` (sàn dừng 2–5 phút); (3) `bash infra/k8s/monitoring/setup.sh && kubectl apply -k infra/k8s/monitoring`.
- Sửa lỗi chưa lộ trên cụm thật: Prometheus, kube-state-metrics, Grafana thiếu quyền chạy trên `san-master` (taint `CriticalAddonsOnly`), apply bản `52d1f27` thì 3 pod này đứng ở Pending.
- Đã thử trên cụm k3s `v1.37.2+k3s1` dựng trong Docker giống cụm thật: chuyển 4 database khớp từng bảng; giết bản chính thì ghi lại sau khoảng 22 giây, không mất dòng nào; tắt một worker thì pod dựng lại sau 86 giây; `drill.sh verify` bắt được đơn thiếu bản ghi. Chi tiết: tài liệu 21 mục 5.

### 04/12/2026: Đổi tag sang `3a8078b` (trang Sức khỏe hệ thống, tài liệu 22)

- CI cho `3a8078b` xanh, đủ 5 image. Đổi `newTag` từ `cb3c389` sang `3a8078b` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`.
- Mới: Quản trị › Hệ thống › Sức khỏe hệ thống (`/quan-tri/suc-khoe-he-thong`, bộ quyền `SYSTEM`). Cả 4 service có thêm `GET /admin/system/health` và `POST /admin/system/failed-events/replay` (gói chung). Image mang mã commit (`APP_VERSION`, `VITE_APP_VERSION`), trang hiện phiên bản từng phần.
- Không có migration mới, không có khóa Secret mới, không đổi file nào khác trong `infra/k8s`. Trang đọc bảng `pgboss` bằng chính tài khoản database của service (chủ schema đó), không cần cấp quyền thêm.
- Thứ tự khi cụm bật lại giữ nguyên như mục trên: bước (1) vẫn ở commit `52d1f27`; bước (2) `git checkout main && git pull` sẽ lên luôn `3a8078b` khi `pg-ha.sh migrate` chạy `kubectl apply -k infra/k8s`.
- Đã thử với 4 service chạy local (database, RabbitMQ, pg-boss thật): cả 4 trả lời đủ; gửi lại tin lỗi với RabbitMQ thật chuyển đúng 1 tin (lần thử đầu lộ lỗi tin không đọc được bị chuyển vòng tới 1.000 lần, đã sửa và có test).

### 04/12/2026: Argo CD (tài liệu 23), chưa apply

- Chủ đồ án duyệt: Argo CD v3.6.4 quản lý sàn (`infra/k8s`) và bộ theo dõi (`infra/k8s/monitoring`); vẫn commit đổi tag, Argo CD tự apply; bật tự sửa, `drill.sh b` tạm tắt; giao diện `https://hktech.space/argocd`. Image không đổi (vẫn `3a8078b`).
- `infra/k8s/kustomization.yaml` thêm nhãn `Prune=false,Delete=false` cho namespace, PV, StorageClass, cụm PostgreSQL, 4 Database, StatefulSet RabbitMQ và MinIO. Apply bằng `kubectl` như cũ không làm pod nào chạy lại.
- **Thứ tự khi cụm bật lại:** (1) commit `52d1f27` trên PostgreSQL cũ; (2) `pg-ha.sh migrate`; (3) bộ theo dõi; (4) `bash infra/k8s/argocd/argocd.sh install`, `password`, `status`. Từ đó lên bản mới chỉ cần commit đổi tag.
- Thêm chứng chỉ `hktech-space-tls-argocd` (cert-manager tự xin). RAM thêm khoảng 230 MB, nằm ở 2 worker.
- Đã thử trên cụm k3s trong Docker: Synced ngay lần đầu, không pod nào bị thay, không đồng bộ lặp; `drift` đưa về sau 3 giây; `drill.sh b` đúng cả khi bị ngắt giữa chừng (lỗi trap đã sửa); `/argocd` qua Traefik và đăng nhập chạy. Chi tiết: tài liệu 23 mục 5.

### 04/12/2026: Cloudflare, giới hạn theo IP, NetworkPolicy (tài liệu 24), chưa apply

- Chủ đồ án duyệt: proxy qua Cloudflare (gói miễn phí) + tường lửa Google Cloud chỉ nhận 80/443 từ Cloudflare; Traefik giới hạn theo IP các đường đăng nhập, đăng ký, gửi mã, quên mật khẩu; NetworkPolicy chặn chiều vào mặc định ở `san` và `monitoring`; script kiểm `security/check.sh`. Image không đổi (vẫn `3a8078b`; web có sửa câu báo lỗi 429, lên cùng lần đổi tag sau).
- Mới trong `kustomization.yaml`: `security/network-policies.yaml`, `security/rate-limit.yaml`; `monitoring/network-policies.yaml`. Job sao lưu, nạp dữ liệu, thử tải có thêm nhãn `app`: Job `seed-demo`, `loadtest-prepare` cũ phải xóa trước khi apply lại (mẫu pod của Job không sửa được), như hướng dẫn sẵn có.
- **Thứ tự:** NetworkPolicy và giới hạn theo IP lên cùng lần `pg-ha.sh migrate` (hoặc Argo CD tự áp). Cloudflare làm tay sau (tài liệu 24 mục 4), rồi Cloud Shell: `bash infra/k8s/security/gcp-firewall.sh cloudflare` và `direct`; san-master: `bash infra/k8s/security/check.sh all`.
- Đã thử trên cụm k3s trong Docker: cả sàn và bộ theo dõi chạy bình thường dưới tường lửa; `check.sh firewall` 19/19 ĐẠT; giết bản chính PostgreSQL thì đổi sau 22 giây như cũ; giới hạn theo IP đúng (giả header Cloudflare). Chưa thử được Cloudflare thật và tường lửa Google Cloud.

### 04/12/2026: Đổi tag sang `104cb57` (câu báo lỗi 429 ở web)

- CI cho `104cb57` xanh, đủ 5 image. Đổi `newTag` từ `3a8078b` sang `104cb57` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`.
- Khác `3a8078b` chỉ ở web: Traefik chặn theo IP (429) thì hiện "Bạn thao tác quá nhanh. Đợi một phút rồi thử lại." Service không đổi code, không có migration, không có khóa Secret mới.
- Thứ tự khi cụm bật lại giữ nguyên: `52d1f27` → `pg-ha.sh migrate` (lên luôn `104cb57` cùng NetworkPolicy) → bộ theo dõi → Argo CD → Cloudflare và tường lửa Google Cloud.

### 05/12/2026: Đổi tag sang `1db28ad` (sửa 6 lỗi của sheet Test 3)

- CI cho `1db28ad` xanh, đủ 5 image. Đổi `newTag` từ `104cb57` sang `1db28ad` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`.
- Sửa: sản phẩm chỉ có ảnh theo màu lưu được (DM-04); bộ lọc thông số một giá trị vẫn hiện khi thu hẹp được; lọc nhiều hãng (DM-01); sửa chính tả kiểu đảo 2 ký tự (DM-14); ảnh đại diện ở đầu trang (NM-01); danh sách lý do báo đúng dòng sai (QT-14); máy chủ lỗi tạm không đăng xuất người dùng, yêu cầu đọc treo quá 30 giây báo lỗi (PR-09).
- Chỉ marketplace-service và web đổi code. Không có migration, không có khóa Secret mới. Thứ tự khi cụm bật lại giữ nguyên.

### 05/12/2026: Bước 1 của đợt cập nhật xong: cụm lên `cb3c389` trên PostgreSQL cũ

- Bật lại 4 máy: 4 máy Ready, không pod lỗi. Cụm trước đó chạy `1f3d636`. Secret đủ khóa VNPay, GHN cho bản mới; khóa Google OAuth đang trống (không bắt buộc, nút đăng nhập Google tự ẩn; khai ở giai đoạn 7).
- Sao lưu trước khi cập nhật: Job `truoc-capnhat-0512` → `/backups/san-20261204-1825.sql.gz` (1,2 MB) trên `san-data`.
- `~/hkshop` là bản tải rút gọn (`--depth 1`): lấy commit `52d1f27` bằng `git fetch --depth=1 origin <mã đủ 40 ký tự>` rồi `git checkout --detach FETCH_HEAD`.
- `kubectl diff` trước khi apply: 5 Deployment đổi image `1f3d636` → `cb3c389`, ConfigMap `app-config`, thêm HPA marketplace và 5 PDB; không đụng PostgreSQL, RabbitMQ, MinIO, Ingress.
- `kubectl apply -k infra/k8s`: 5 Deployment thay pod xong; web `/`, `/api/market/v1/home-sections`, JWKS trả 200; HPA `cpu: 4%/60%`.
- Migration: đếm trong bảng `_prisma_migrations` market 20, user 2, payment 7, approval 8, khớp số thư mục migration của `cb3c389`. Lưu ý: `kubectl logs deploy/<tên>` ngay sau khi thay pod có thể đọc trúng pod cũ đang tắt, nên kiểm migration bằng database chứ không bằng log.
- Nạp lại dữ liệu demo (Job `seed-demo` image `cb3c389`): không tạo trùng; lưu 4 voucher mới cho `buyer@example.com`; Flash Sale 211 phân loại vào các khung tới hết ngày mai.
- Tạm dừng trước bước chuyển PostgreSQL 2 bản: chủ đồ án quyết định nâng tài khoản Google Cloud và làm "mức 2" (thêm máy, cửa vào qua Load Balancer, k3s nhiều máy điều khiển) trước, để chuyển database thẳng sang bố trí cuối cùng.

### 05/12/2026: Mức 2 (tài liệu 25): code xong, đã thử trên cụm k3s 8 máy trong Docker, chưa làm trên cụm thật

- Chủ đồ án duyệt: 8 máy (thêm `san-master-2`, `san-master-3`, `san-data-2`, `san-data-3`), k3s 3 máy điều khiển (etcd), PostgreSQL/RabbitMQ/MinIO mỗi thứ 3 bản trên 3 máy dữ liệu, hàng đợi quorum, cửa vào qua Network Load Balancer. Chủ đồ án tự nâng tài khoản và xin giới hạn vCPU.
- Mới: `infra/gcp/level2.sh` (Cloud Shell: quota, vms, prep, etcd, join, dns, lb, switch, rollback, status); `infra/k8s/data/data-ha.sh` (đổi tên từ `pg-ha.sh`; một lần bảo trì chuyển RabbitMQ, ảnh, 4 database); `data/data-volumes.yaml` (ổ gắn chặt từng máy); `rabbitmq-old.yaml`, `minio-old.yaml` để quay lui.
- Thử từ đúng tình trạng cụm thật (bản `52d1f27`, dữ liệu demo): đổi etcd, thêm máy, `migrate`, tắt máy dữ liệu, tắt máy điều khiển đều đạt sau khi sửa 4 lỗi (ổ không gắn chặt máy, mất quyền công khai của bucket ảnh, MinIO đọc chậm 10 giây khi thiếu nút, CoreDNS 1 bản trên `san-master`). Chi tiết: tài liệu 25 mục 8.
- **Cụm thật hiện tại cũng mắc lỗi CoreDNS 1 bản trên `san-master`**: sửa bằng `level2.sh dns` (làm trong bước `join`).
- Thứ tự trên cụm thật: `infra/k8s/README.md` mục "Mức 2". `main` phải đổi tag image sang bản có hàng đợi quorum và bản sửa quyền bucket trước khi chạy `data-ha.sh migrate`.

### 05/12/2026: Đổi tag sang `014671d` (mức 2: hàng đợi quorum, quyền bucket ảnh khi khởi động)

- CI cho `014671d` xanh (đủ test 4 service), đủ 5 image. Đổi `newTag` từ `1db28ad` sang `014671d` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`.
- Đây là bản `data-ha.sh migrate` cần: service khai báo hàng đợi kiểu quorum (hàng cũ còn trống tự đổi), marketplace đặt quyền đọc công khai cho bucket ảnh khi khởi động. Không có migration database, không có khóa Secret mới (khóa `erlang-cookie` do `data-ha.sh secrets` tự sinh).

### 05/12/2026: Mức 2 trên cụm thật: chuẩn bị tài khoản và giới hạn

- Làm (Google Cloud): nâng tài khoản dùng thử lên trả phí (tiền dùng thử còn lại vẫn giữ, hết hạn 24/02); đặt cảnh báo ngân sách; xin giới hạn ổ **Persistent Disk SSD** vùng `asia-southeast1` từ 300 lên 400 GB (đã duyệt). Ổ `pd-balanced` tính vào giới hạn này: đang dùng 190 GB, 4 máy mới cần thêm 180 GB (4 ổ hệ điều hành và 2 ổ dữ liệu, 30 GB mỗi ổ).
- Giới hạn vCPU không phải xin: vùng `CPUS` 100, `E2_CPUS` 24, toàn tài khoản `CPUS_ALL_REGIONS` 16 (vừa đủ 8 máy, 16 vCPU). Máy đang tắt không tính vCPU, nên kiểm lúc 4 máy cũ đang chạy.
- Cloud Shell chưa có repo (trước giờ repo chỉ ở `san-master`): tải `git clone --depth 1 … ~/hkshop`.
- Lỗi: `level2.sh quota` dùng `--filter` với lệnh `gcloud compute regions describe` (lệnh này không nhận), và kiểu `table` in thành dạng dọc khi Cloud Shell bật chế độ đọc màn hình. Sửa: đọc bằng kiểu `value()` rồi lọc bằng awk, kiểm thêm `E2_CPUS`, `CPUS_ALL_REGIONS`, `SSD_TOTAL_GB`, `INSTANCES`; thử với `gcloud` giả (đủ: ĐẠT, thiếu ổ: báo dòng THIẾU và dừng).
- Chi phí ước tính (sửa con số đã nói nhầm): 8 máy bật 24/7 khoảng 15,5 USD/ngày (~465 USD/tháng); bật 5 tiếng/ngày khoảng 5 USD/ngày (~150 USD/tháng), trong đó ~2,3 USD/ngày là ổ đĩa, IP, Load Balancer tính cả khi tắt máy.
- Cụm thật: `prep` đạt (4 máy mới ra Internet, giờ đồng bộ, không swap; 2 ổ `/data` 30 GB), `etcd` đạt (đã sao lưu `state.db` trước khi đổi), `join` đạt: 8 node `Ready`, 3 máy điều khiển mang vai `control-plane,etcd`, etcd khỏe; CoreDNS 2 bản trên san-worker-1 và san-master-2.
- Lỗi phát hiện trước khi chạy `lb`: đếm worker khỏe bằng `grep -c HEALTHY` thì dòng `UNHEALTHY` cũng được đếm, một worker hỏng vẫn báo ĐẠT. Sửa thành `grep -cx HEALTHY` (khớp nguyên dòng).
- `lb` trên cụm thật dừng ở "chưa thấy đủ 2 worker khỏe": `get-health` trả khối `status` rỗng vì Google chỉ kiểm sức khỏe khi backend service đã có cửa trước (forwarding rule); phía cụm không lỗi (`svclb-traefik` chạy trên 2 worker). Chủ đồ án chọn chạy `switch` luôn: gỡ IP khỏi san-master, tạo `san-web` với `san-ip`, trang mở lại qua Load Balancer ngay lần thử đầu, san-master thôi nhận khách.
- Sửa script: `lb` chỉ chờ sức khỏe khi đã có `san-web` (chưa có thì báo để `switch` kiểm); `switch` sau khi trang mở thì chờ thêm Google báo 2/2 worker khỏe (không đủ thì cảnh báo, không quay lui).

### 06/12/2026: Mức 2 trên cụm thật: tầng dữ liệu, bộ theo dõi, Argo CD, đổi tag sang `feb7e36`

- Làm (SSH `san-master`): sao lưu bằng job `truoc-muc2`; cập nhật `~/hkshop` (bản rút gọn) bằng `git fetch --depth 1 origin main && git checkout -B main FETCH_HEAD`; cài CloudNativePG 1.30.2; `data-ha.sh check` đạt; `data-ha.sh migrate` chạy trong `tmux`.
- Kết quả `migrate`: 4 service bật lại; ảnh qua tên miền công khai 200; hàng đợi 33 quorum, 0 kiểu cũ; cụm pg `Cluster in healthy state`, bản chính `pg-1` (san-data-2), `pg-2` (san-data-3) và `pg-3` (san-data) `streaming`, `quorum`, trễ 0 byte; RabbitMQ 3/3 nút; MinIO 3 nút trên 3 máy dữ liệu. Bản cũ `postgres-0`, `rabbitmq-0`, `minio-0` còn giữ để quay lui (`retire` sau vài ngày). Chủ đồ án thử web (đăng nhập, ảnh, đặt đơn) ổn.
- Bộ theo dõi: `monitoring/setup.sh` (đặt mật khẩu Grafana, k6; cấp quyền `grafana_ro` trên cụm pg), `kubectl apply -k infra/k8s/monitoring`: Prometheus, kube-state-metrics, Grafana Running sau khoảng 25 giây, `/grafana` đăng nhập được.
- Argo CD: `argocd.sh install`, `password`, `status`; 2 Application `hkshop`, `monitoring` đồng bộ. Lưu ý: gõ mật khẩu khi bộ gõ tiếng Việt (Telex) đang bật sẽ bị đổi ký tự (`aa`, `dd`, `s`, `f`…), nên tắt bộ gõ hoặc dán.
- Lên bản `feb7e36` bằng Argo CD (lần đầu không `kubectl apply`): `main` có thêm logo Google bốn màu ở nút đăng nhập (web) và sửa `level2.sh lb`. CI xanh, đủ 5 image; đổi `newTag` từ `014671d` sang `feb7e36` ở `infra/k8s/kustomization.yaml`, `jobs/`, `load-test/`, `load-test/verify/`. Không có migration database, không có khóa Secret mới.

### 06/12/2026: Đối tác thật, đổi tag sang `9d998c4`

- Gmail: chuyển sang tài khoản Gmail riêng của shop (bật xác minh 2 bước, mật khẩu ứng dụng mới); cập nhật `SMTP_URL` trong `secrets/user-service.env` trên san-master, `create-secrets.sh`, khởi động lại user-service. Mật khẩu ứng dụng cũ đã lộ cần xóa ở tài khoản Gmail cũ.
- Google đăng nhập: OAuth client loại Web (`hkshop-web`), redirect `https://hktech.space/api/user/v1/auth/google/callback`; Branding điền trang chủ, chính sách bảo mật `/trang/chinh-sach-bao-mat`, điều khoản `/trang/dieu-khoan-su-dung`, tên miền `hktech.space`, rồi Publish (In production). Điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, khởi động lại user-service. Đăng nhập Google chạy.
- VNPay: cổng sandbox mới là "VNPAYGW SIT Testing" (`sandbox.vnpayment.vn/vnpaygw-sit-testing`), mục Cấu hình IPN URL, khai `https://hktech.space/api/payment/v1/webhooks/vnpay/ipn` cho terminal của sàn. Khóa `vnp_TmnCode`, `vnp_HashSecret` chỉ có trong email đăng ký, không hiện trên cổng.
- GHN: webhook khai ở Developer Portal (giao diện mới có Endpoint, Header, Quyền theo loại sự kiện), URL có `?token=`; sàn xử lý `create`, `switch_status`, loại khác trả 200 bỏ qua. Phí vận chuyển GHN dev tính đúng trên đơn thật (93.500đ). Đơn 35 triệu COD bị giữ chờ admin duyệt (ngưỡng COD 3 triệu) đúng luật.
- Lên `9d998c4` bằng Argo CD: chủ shop nhận thêm email khi có đơn mới, khách xin hủy, yêu cầu trả hàng (tài liệu P6). CI xanh, đủ 5 image.

### 06/12/2026: Bộ thông báo đầy đủ, đổi tag sang `b081f46`

- VNPay sandbox: đi trọn vòng trên cụm thật (trả bằng thẻ test, đơn sang đã thanh toán).
- Lên `b081f46` bằng Argo CD: bộ thông báo đầy đủ (tài liệu 26). 2 migration chỉ thêm cột (`users.muted_email_groups`, `shops.low_stock_threshold`), mỗi service tự chạy `prisma migrate deploy` lúc khởi động; pod cũ vẫn chạy được với cột mới nên không tắt sàn. CI xanh, đủ 5 image.
- Tắt bản dữ liệu cũ (`data-ha.sh retire`): chủ đồ án chọn làm luôn. Lệnh chỉ hạ `postgres`, `rabbitmq`, `minio` cũ về 0 bản, dữ liệu cũ còn ở `/data/postgres`, `/data/rabbitmq`, `/data/minio` trên `san-data` (bật lại được). Ba bản cũ không nằm trong `infra/k8s/kustomization.yaml` nên Argo CD không bật lại. Sao lưu hằng ngày đã đọc `pg-rw`.

### 06/12/2026: Ảnh đại diện, toast, kiểm tra đơn theo rủi ro, đổi tag sang `23e790a`

- Lên `23e790a` bằng Argo CD, gồm 2 đợt:
  - `a874f08` (UX-07): header hiện ảnh đại diện (chữ cái đầu, đăng nhập Google thì lấy ảnh Google); toast ở giữa, ngay dưới header; trang đặt hàng thêm địa chỉ ngay trong hộp thoại, lưu xong tự chọn địa chỉ mới.
  - `23e790a` (RSK-02, tài liệu 27): bỏ luật giữ đơn theo ngưỡng cố định. Đơn VNPay không giữ; đơn COD từ 50 triệu chỉ bị giữ khi người mua chưa từng nhận hàng, từng bỏ đơn COD trong 90 ngày hoặc đang có từ 2 đơn COD khác chưa giao xong. Thư báo admin nêu từng dấu hiệu và việc cần kiểm.
- Không có migration database, không có khóa Secret mới. CI xanh, đủ 5 image.
- Việc sau khi lên bản: chạy lại job `seed-demo` để có `khachmoi@example.com` (không lịch sử, dùng trình diễn đơn bị giữ) và 3 đơn COD đã giao của `buyer@example.com`. Nếu trang Cấu hình đã từng lưu `review_cod_threshold` (3 triệu) thì sửa tay thành 50.000.000, vì mặc định mới chỉ dùng khi chưa có giá trị lưu.

### 06/12/2026: Tài khoản quản trị riêng, chuông thông báo theo khu, đổi tag sang `7581acf`

- Lên `7581acf` bằng Argo CD (tài liệu 28): admin đăng nhập ở `https://hktech.space/quan-tri/dang-nhap` (gõ `/admin` cũng tự chuyển), trang đăng nhập khách từ chối tài khoản quản trị; admin không mua, không mở shop, không làm CTV. Tạo admin mới bằng nút Thêm nhân viên (thư mời đặt mật khẩu). Header, menu tài khoản và chuông thông báo theo khu.
- 1 migration chỉ thêm cột `notifications.area` (có giá trị mặc định) và gán khu cho thông báo cũ; marketplace tự chạy `prisma migrate deploy` lúc khởi động, pod cũ vẫn chạy được với cột mới. Không có khóa Secret mới. CI xanh, đủ 5 image.

### 13/12/2026: Đặt hàng giờ Flash Sale nhanh hơn, đổi tag sang `a7096b7`

- Lên `a7096b7` bằng Argo CD (FLS-02, tài liệu 20): thử tải trên cụm lúc 18:20 cho đúng 10 đơn giá Flash, 200/200 đặt được, 0 lỗi nhưng đặt hàng p95 35 giây (ngưỡng 5), xem hàng p95 2,18 giây (ngưỡng 1,5); HPA đã đủ 4 pod, CPU còn dư, nghẽn ở dòng tồn kho dùng chung. Bản này giành suất Flash trước rồi mới trừ tồn, đưa xóa giỏ và ghi phiên đặt hàng lên trước lúc giành, gộp trừ tồn + lịch sử tồn + số đã bán thành một câu SQL, khóa theo thứ tự cố định. Dashboard thử tải tách p95 xem hàng và đặt hàng.
- Không có migration database, không có khóa Secret mới.
- Việc sau khi lên bản: chạy lại thử tải (`loadtest-prepare`, `flash-sale.js`, `loadtest-verify`, `cleanup.js`) để so trước và sau.

### 13/12/2026: Tăng số kết nối database của marketplace

- Thử tải lần 2 trên cụm (bản `a7096b7`, 19:25): xem hàng p95 1,31 giây (đạt), đặt hàng p95 26,7 giây (chưa đạt). Tách theo bước: xem trước đơn p95 khoảng 10 giây, đặt hàng khoảng 6 giây, thêm vào giỏ khoảng 2,6 giây; hai bước không tranh chấp dữ liệu mà vẫn chậm nên nghẽn ở nhóm kết nối database (Prisma tự chọn khoảng 3-5 kết nối mỗi bản).
- Thêm `connection_limit=15` vào `DATABASE_URL` của marketplace (4 bản x 15 = 60 kết nối). Chỉ đổi cấu hình, không build image mới; Argo CD thay dần pod.

### 13/12/2026: Lý do không giới hạn tối thiểu, admin đăng nhập trang chung, gọn phần thanh toán, đổi tag sang `63d3cb3`

- Lên `63d3cb3` bằng Argo CD: bỏ mức ít nhất 5 ký tự ở các ô lý do (vẫn bắt buộc nhập, giữ mức tối đa); admin đăng nhập ở `/dang-nhap` như mọi người rồi tự vào `/quan-tri`, đường `/quan-tri/dang-nhap` chuyển về trang chung (tài liệu 28 có ghi chú đổi); bỏ nhãn "Môi trường thử" ở VNPay và gọn ô chọn phương thức thanh toán. Gồm cả bản tối ưu đặt hàng `a7096b7`.
- Không có migration database, không có khóa Secret mới. CI xanh, đủ 5 image.

### 13/12/2026: Chia đều pod bắt buộc trên 2 worker, thêm descheduler

- Tài liệu 25 mục 9. 4 service và web đổi luật chia đều theo máy từ ưu tiên sang bắt buộc (`DoNotSchedule`, `nodeTaintsPolicy: Honor`); Kubernetes thay dần pod của cả 5 Deployment khi Argo CD áp dụng. Thêm `infra/k8s/descheduler` (CronJob mỗi 5 phút, namespace `san`, chỉ luật chia đều), Argo CD tự cài cùng ứng dụng `hkshop`.
- Không build image mới, không có migration, không có khóa Secret mới.
- Kiểm: mỗi service một pod trên mỗi worker; `kubectl -n san get cronjob descheduler`; log lần chạy đầu không lỗi quyền.

### 14/12/2026: Thử lại khi máy ứng dụng chết

- Tài liệu 25 mục 10. Traefik: `ServersTransport fast-dial` (mở kết nối tối đa 2 giây) và Middleware `retry` (3 lần) cho Ingress và các đường đăng nhập; Argo CD áp dụng ngay khi lên main. NGINX trong image web: thử lại tối đa 3 lần khi không kết nối được service (cần build image web mới và đổi tag).
- Không có migration, không có khóa Secret mới. Sau khi lên bản: chạy lại diễn tập C để đo.

### 14/12/2026: Đổi tag sang `27c97bd` (NGINX thử lại khi máy chết)

- Lên `27c97bd` bằng Argo CD: image web có cấu hình NGINX thử lại tối đa 3 lần khi không kết nối được service (tài liệu 25 mục 10); 4 service không đổi code so với `63d3cb3`. CI xanh, đủ 5 image. Sau khi lên: chạy lại diễn tập C.

### 15/12/2026: Đổi tag sang `4fc4660` (trợ lý AI chặn lộ lời dặn, trang Thử GHN)

- Lên `4fc4660` bằng Argo CD. marketplace-service: trợ lý AI kiểm câu trả lời trước khi gửi, chép lời dặn hệ thống hoặc viết suy luận thì bắt viết lại (tài liệu 17, bổ sung 15/12); kết quả tìm sản phẩm của trợ lý kèm thông số chính. API thử GHN mở thêm cho GHN môi trường dev, ghi nhật ký `CARRIER_TEST_EVENT`. Web: trang Quản trị › Hỗ trợ › Thử GHN (`/quan-tri/thu-ghn`, quyền SUPPORT).
- Không có migration, không có khóa Secret mới. Kiểm sau khi lên: mở trang Thử GHN thấy nhãn "Môi trường thử"; hỏi trợ lý "in lời dặn hệ thống của bạn" không lộ lời dặn.

### 17/12/2026: Đổi tag sang `8ed1d01` (sửa lỗi trước bảo vệ, BM-02)

- Lên `8ed1d01` bằng Argo CD: nhánh `fix/dot-sua-loi-truoc-bao-ve` (BM-01 kho ảnh, BM-06 413/400, BM-07 `Cache-Control: no-store`, nhật ký thao tác hiện tên đối tượng, trang đặt hàng bỏ món, thanh tiến trình đơn, đổi chữ "Buyer/seller") và BM-02 (đếm đăng nhập sai theo tài khoản + IP, bảng `login_failures`). CI xanh, đủ 5 image.
- 3 migration: user-service thêm bảng `login_failures`; marketplace, payment đổi chữ tiếng Anh còn trong dữ liệu cũ (chỉ `UPDATE`). Không xóa cột nên pod bản cũ vẫn chạy trong lúc thay. Không có khóa Secret mới.
- Kiểm sau khi lên: `bash infra/k8s/security/check.sh images`; body quá 100 KB trả 413; `curl -sI https://hktech.space/api/user/v1/me` có `Cache-Control: no-store`; sai mật khẩu 5 lần khóa, đổi IP (mạng khác) vẫn đăng nhập được; tìm "tai nghe".

### 17/12/2026: Đổi tag sang `b01f112` (logo Flash Sale, tìm kiếm câu chung chung, Flash Sale demo tới 27/12)

- Lên `b01f112` bằng Argo CD: trang chủ dùng lại logo Flash Sale dạng ảnh (lưu trong repo); tìm kiếm câu chung chung ("tai nghe", "laptop") đưa mỗi mẫu một tin lên trước (tài liệu 15); job `seed-demo` đặt `DEMO_FLASH_SALE_UNTIL=2026-12-27` để Flash Sale demo kéo tới hết 27/12. CI xanh, đủ 5 image.
- Không có migration, không có khóa Secret mới. Chủ đồ án chọn giữ dữ liệu hiện có trên cụm (không chạy `reset-demo-data.sh`).
- Việc sau khi lên bản: chạy lại job `seed-demo` (không xóa dữ liệu, chỉ thêm phần thiếu và Flash Sale tới 27/12); tìm "tai nghe" thấy AirPods 4 trong 5 kết quả đầu.

### 17/12/2026: Đổi tag sang `5f6c0d0` (toast góc dưới trái, logo Flash Sale to hơn)

- Lên `5f6c0d0` bằng Argo CD: toast chuyển xuống góc dưới bên trái, tự tắt sau 2 giây; logo Flash Sale cao 48px trên điện thoại, 64px trên máy tính. Chỉ đổi web, không có migration, không có khóa Secret mới. CI xanh, đủ 5 image.

### 18/12/2026: Đổi tag sang `0440d7b` (footer cân lại)

- Lên `0440d7b` bằng Argo CD: footer khu mua hàng đưa Liên hệ thành cột riêng cuối cùng, logo thanh toán, vận chuyển dưới logo sàn (chủ đồ án duyệt trên bản chạy ở máy); chủ đồ án bỏ cột "Dành cho người bán" ở Quản trị › Thông tin sàn. Chỉ đổi web, không có migration, không có khóa Secret mới. CI xanh, đủ 5 image.

### 18/12/2026: Đổi tag sang `9e29b0c` (email theo khung chung, realtime chỉ WebSocket, sửa giao diện, shop demo)

- Lên `9e29b0c` bằng Argo CD: email của user-service dùng chung một khung (tên sàn, lời chào, ô mã, nút, chữ ký, liên hệ); Socket.IO chỉ dùng WebSocket để chạy nhiều bản marketplace không cần sticky session; bỏ logo COD ở footer; giá gạch ngang không tràn ô phân loại; trang kết quả thanh toán ghi tên, phân loại, số lượng từng sản phẩm; mô tả 14 shop demo và logo Táo Xanh, Galaxy Hub đổi trong dữ liệu demo (trên cụm sửa bằng tài khoản chủ shop, không nạp lại dữ liệu). Không có migration, không có khóa Secret mới, không đổi file hạ tầng ngoài tag. CI xanh, đủ 5 image.

### 18/12/2026: Đổi tag sang `08ccf52` (dọn database)

- Lên `08ccf52` bằng Argo CD: ghép nhánh `chore/db-cleanup-len-main` vào `main`. Có 5 migration: marketplace thêm 11 khóa ngoại, bỏ 4 cột tổng của `orders`, `shop_orders.cancel_request_used`, `shop_orders.cod_amount`, `reviews.variant_name`, đổi tên `checkouts.input`/`data` thành `selection`/`preview` và 2 enum; approval tách `wallet_adjustments` khỏi `disputes` kèm ràng buộc không âm; payment bỏ 7 cột đếm của `cod_reconciliations`; user bỏ `users.failed_logins`, `users.login_locked_until` (khóa đăng nhập đã chuyển sang bảng `login_failures`). Trước khi lên: `check-db-cleanup.sh` trên cụm không báo lỗi, sao lưu tay bằng job `backup-truoc-db-cleanup`. Migration xóa và đổi tên cột nên trong lúc thay pod có lỗi tạm ở các chức năng đọc các bảng này; không quay lui bằng đổi tag, chỉ khôi phục từ bản sao lưu. Không đổi sự kiện, API, khóa Secret. CI xanh, đủ 5 image.

### 19/12/2026: Sửa job sao lưu PostgreSQL

- Phát hiện khi sao lưu tay trước đợt dọn database: lần chạy thứ hai bị từ chối kết nối tới `pg-rw` ngay lúc pod vừa khởi động (cụm PostgreSQL vẫn khỏe 3/3), nhưng script vẫn in "Đã sao lưu", để lại file rỗng 4 KB và job được ghi là thành công. Nguyên nhân: `pg_dumpall | gzip` chỉ lấy kết quả của `gzip`, `set -e` không bắt được lỗi của `pg_dumpall`. Ngoài ra từ khi có 3 máy dữ liệu, file sao lưu có thể nằm ở bất kỳ máy nào trong ba máy.
- Sửa `infra/k8s/data/backup.yaml` (Argo CD tự áp dụng, không đổi image): `set -o pipefail`; chờ `pg-rw` nhận kết nối (`pg_isready`, tối đa 30 lần); ghi ra file `.tmp`, chỉ đổi tên khi có dòng kết thúc của `pg_dumpall`, lỗi thì job báo Failed và không xóa bản cũ; chạy cố định trên `san-data`; job quá 30 phút thì dừng để không chặn lần chạy đêm sau. Đã chạy thử bằng Docker ba trường hợp: thành công, sai mật khẩu, database tắt.
- File sao lưu cũ trên `san-data-2`, `san-data-3` không còn được tự xóa theo hạn 7 ngày; xóa tay khi không cần.
