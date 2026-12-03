# Kubernetes (k3s): HK Shop trên Google Cloud

Dùng khi chạy thử và demo (DEPLOY-01); khi code hằng ngày dùng `infra/docker-compose.yml`. Cách bố trí máy và lý do: `docs/trien-khai/03-cach-trien-khai.md`; nhật ký từng bước đã làm: `docs/trien-khai/04-nhat-ky-trien-khai.md`.

## Gồm những gì

| File                                                       | Nội dung                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `kustomization.yaml`                                       | Gom mọi file, đổi tag image một chỗ (`kubectl apply -k infra/k8s`)                                         |
| `namespace.yaml`                                           | Không gian tên `san`                                                                                       |
| `data/postgres.yaml`                                       | PostgreSQL 16 (4 database, mỗi service một tài khoản, extension `unaccent`, `pg_trgm`)                     |
| `data/rabbitmq.yaml`, `data/redis.yaml`, `data/minio.yaml` | RabbitMQ (tắt chờ bận của Erlang), Redis (cầu nối Socket.IO), MinIO (ảnh, bằng chứng, biên lai)            |
| `data/backup.yaml`                                         | Sao lưu PostgreSQL hằng ngày 3 giờ sáng ra `/data/backups`, giữ 7 ngày                                     |
| `apps/*.yaml`                                              | 4 service + web, mỗi cái 2 bản chia ra 2 worker, kiểm tra sống bằng `/health`, giới hạn RAM                |
| `apps/config.yaml`                                         | Cấu hình chung: tên miền, địa chỉ các service gọi nhau trong cụm                                           |
| `ingress.yaml`                                             | `https://hktech.space`: `/` vào web, `/san-public/` vào MinIO (ảnh công khai); HTTP tự chuyển HTTPS        |
| `jobs/seed-demo.yaml`                                      | Nạp dữ liệu demo, chạy tay một lần                                                                         |
| `secrets/create-secrets.sh`                                | Tạo Secret: tự sinh mật khẩu database, RabbitMQ, MinIO, khóa ký JWT; đọc khóa bên ngoài từ `secrets/*.env` |

Bố trí: dữ liệu ghim vào máy `san-data` (nhãn `hkshop/role=data`, lưu ở ổ `/data` riêng); ứng dụng chạy trên 2 worker (nhãn `hkshop/role=app`); `san-master` chỉ điều khiển và nhận cổng 80/443. Không có mật khẩu hay khóa nào trong các file YAML: tất cả nằm trong Secret tạo trên `san-master`.

Image do GitHub Actions build khi code vào `main` (job `images` trong `.github/workflows/ci.yml`), tag là 7 ký tự đầu mã commit. Image công khai trên ghcr (theo repo công khai, không chứa khóa hay mật khẩu) nên cụm kéo không cần token.

## Triển khai lần đầu (trên `san-master`)

1. Lấy code về máy master (chỉ cần thư mục `infra/k8s`):

   ```bash
   git clone --depth 1 https://github.com/dhieuu204/Ecommerce_PTIT.git hkshop && cd hkshop
   ```

2. Điền khóa bên ngoài (không commit, không gửi qua chat):

   ```bash
   cd infra/k8s/secrets
   cp user-service.env.example user-service.env
   cp payment-service.env.example payment-service.env
   cp marketplace-service.env.example marketplace-service.env
   nano user-service.env   # tương tự 2 file kia
   cd ../../..
   ```

3. Tạo Secret:

   ```bash
   sh infra/k8s/secrets/create-secrets.sh
   ```

4. Dựng cả hệ thống, theo dõi tới khi mọi pod `Running` và `READY`:

   ```bash
   kubectl apply -k infra/k8s
   kubectl -n san get pods -o wide -w
   ```

5. Nạp dữ liệu demo (một lần). Đặt mật khẩu riêng cho các tài khoản demo trước (gõ không hiện chữ, ít nhất 8 ký tự; `demo12345` ghi công khai trong repo nên Job từ chối):

   ```bash
   read -rsp 'Mat khau demo: ' P && echo && kubectl -n san create secret generic demo-account --from-literal=password="$P"; unset P
   kubectl kustomize infra/k8s/jobs | kubectl -n san apply -f -
   kubectl -n san logs -f job/seed-demo --all-containers
   ```

6. Kiểm tra chứng chỉ và mở web:

   ```bash
   kubectl -n san get certificate
   curl -sI https://hktech.space | head -1
   ```

## Cập nhật bản mới

Code vào `main` → GitHub Actions kiểm tra rồi build image. Đổi `newTag` trong `kustomization.yaml` (và `jobs/kustomization.yaml`) thành mã commit mới, rồi:

```bash
git pull && kubectl apply -k infra/k8s
kubectl -n san rollout status deployment/marketplace-service
```

Sửa khóa trong `secrets/*.env`: chạy lại `create-secrets.sh` rồi `kubectl -n san rollout restart deployment <tên>`.

## Trước buổi bảo vệ

- Mở tài liệu API: đổi `SWAGGER_ENABLED` trong `apps/config.yaml` thành `'true'`, `kubectl apply -k infra/k8s` rồi `kubectl -n san rollout restart deployment user-service marketplace-service payment-service approval-service`. Xong đổi lại.
- Flash Sale demo chỉ có tới hết ngày kế ngày nạp: chạy lại Job nạp dữ liệu sáng hôm bảo vệ (`kubectl -n san delete job seed-demo` rồi làm lại bước 5; không tạo trùng).

## Thử tải Flash Sale và bộ theo dõi

Tài liệu 20. `apps/autoscaling.yaml` (HPA marketplace 2 → 4 bản, PDB mỗi service) nằm trong `kubectl apply -k infra/k8s`. Bộ theo dõi (Prometheus, kube-state-metrics, Grafana ở `https://hktech.space/grafana/`) và Job chuẩn bị thử tải apply riêng; các bước ở `load-test/README.md`:

```bash
bash infra/k8s/monitoring/setup.sh && kubectl apply -k infra/k8s/monitoring   # lần đầu
kubectl kustomize infra/k8s/load-test | kubectl -n san apply -f -          # trước mỗi lần thử
```

Tag image của `load-test/` và `load-test/verify/` đổi cùng lúc với `kustomization.yaml`.

## Đổi tên miền

Đường dẫn ảnh lưu kèm tên miền trong database. Đổi tên miền: sửa `apps/config.yaml`, `ingress.yaml`, sao lưu, rồi thay tiền tố `https://hktech.space/san-public/` ở các cột `shops.logo_url`, `shops.cover_url`, `product_images.url`, `reviews.images`, `banners.image_url` (và ảnh chụp trong đơn, chat).

## Lệnh hay dùng

```bash
kubectl -n san get pods -o wide                 # pod nào chạy trên máy nào
kubectl -n san logs -f deploy/marketplace-service
kubectl -n san describe pod <tên-pod>           # vì sao pod chưa chạy
kubectl -n san create job --from=cronjob/postgres-backup backup-tay   # sao lưu ngay
```

Khôi phục từ bản sao lưu (trên `san-data`, file ở `/data/backups`): `gunzip -c <file> | kubectl -n san exec -i postgres-0 -- psql -U postgres`.
