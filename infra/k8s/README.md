# Kubernetes (k3s): HK Shop trên Google Cloud

Dùng khi chạy thử và demo (DEPLOY-01); khi code hằng ngày dùng `infra/docker-compose.yml`. Cách bố trí máy và lý do: `docs/trien-khai/03-cach-trien-khai.md`; nhật ký từng bước đã làm: `docs/trien-khai/04-nhat-ky-trien-khai.md`.

## Gồm những gì

| File                                                       | Nội dung                                                                                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `kustomization.yaml`                                       | Gom mọi file, đổi tag image một chỗ (`kubectl apply -k infra/k8s`)                                                                                                                                     |
| `namespace.yaml`                                           | Không gian tên `san`                                                                                                                                                                                   |
| `data/postgres-ha.yaml`                                    | PostgreSQL 16 chạy 2 bản bằng CloudNativePG (bản chính `san-data`, bản phụ `san-worker-1`, sao chép đồng bộ, tự đổi bản chính), 4 database, mỗi service một tài khoản, extension `unaccent`, `pg_trgm` |
| `data/pg-ha.sh`                                            | Tạo Secret và thư mục dữ liệu cho cụm pg, chuyển dữ liệu từ bản cũ, xem bản nào đang là bản chính                                                                                                      |
| `data/postgres.yaml`                                       | Bản cũ (một bản), không còn trong `kustomization.yaml`; giữ để quay lui                                                                                                                                |
| `data/rabbitmq.yaml`, `data/redis.yaml`, `data/minio.yaml` | RabbitMQ (tắt chờ bận của Erlang), Redis (cầu nối Socket.IO), MinIO (ảnh, bằng chứng, biên lai)                                                                                                        |
| `data/backup.yaml`                                         | Sao lưu PostgreSQL hằng ngày 3 giờ sáng ra `/data/backups`, giữ 7 ngày                                                                                                                                 |
| `apps/*.yaml`                                              | 4 service + web, mỗi cái 2 bản chia ra 2 worker, kiểm tra sống bằng `/health`, giới hạn RAM                                                                                                            |
| `apps/config.yaml`                                         | Cấu hình chung: tên miền, địa chỉ các service gọi nhau trong cụm                                                                                                                                       |
| `ingress.yaml`                                             | `https://hktech.space`: `/` vào web, `/san-public/` vào MinIO (ảnh công khai); HTTP tự chuyển HTTPS                                                                                                    |
| `jobs/seed-demo.yaml`                                      | Nạp dữ liệu demo, chạy tay một lần                                                                                                                                                                     |
| `secrets/create-secrets.sh`                                | Tạo Secret: tự sinh mật khẩu database, RabbitMQ, MinIO, khóa ký JWT; đọc khóa bên ngoài từ `secrets/*.env`                                                                                             |
| `monitoring/`, `load-test/`                                | Prometheus, Grafana (2 bảng: thử tải Flash Sale, diễn tập sự cố), Job chuẩn bị thử tải; apply riêng                                                                                                    |
| `drill/drill.sh`                                           | Diễn tập sự cố: xóa pod, tắt RabbitMQ, tắt máy, giết bản chính PostgreSQL, rồi kiểm không mất đơn                                                                                                      |
| `argocd/`                                                  | Argo CD: cụm tự đồng bộ theo `main` (Application `hkshop`, `monitoring`), giao diện `https://hktech.space/argocd`, script `argocd.sh`                                                                  |
| `security/`                                                | NetworkPolicy (chặn vào mặc định), giới hạn theo IP các đường đăng nhập/đăng ký, script kiểm `check.sh`, khóa tường lửa Google Cloud `gcp-firewall.sh`                                                 |

Bố trí: dữ liệu ghim vào máy `san-data` (nhãn `hkshop/role=data`, lưu ở ổ `/data` riêng), riêng PostgreSQL có thêm bản phụ ở `san-worker-1`; ứng dụng chạy trên 2 worker (nhãn `hkshop/role=app`); `san-master` chỉ điều khiển và nhận cổng 80/443. Không có mật khẩu hay khóa nào trong các file YAML: tất cả nằm trong Secret tạo trên `san-master`.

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

3. Cài operator CloudNativePG (một lần cho cả cụm, quản lý PostgreSQL 2 bản), tạo Secret và thư mục dữ liệu:

   ```bash
   kubectl apply --server-side -f https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/release-1.30/releases/cnpg-1.30.2.yaml
   kubectl -n cnpg-system rollout status deployment cnpg-controller-manager
   sh infra/k8s/secrets/create-secrets.sh
   bash infra/k8s/data/pg-ha.sh dirs
   ```

4. Dựng cả hệ thống, theo dõi tới khi mọi pod `Running` và `READY`:

   ```bash
   kubectl apply -k infra/k8s
   kubectl -n san get pods -o wide -w
   bash infra/k8s/data/pg-ha.sh status    # 2 bản, có một bản chính
   bash infra/k8s/data/pg-ha.sh harden    # mỗi database chỉ chủ của nó vào được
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

Code vào `main` → GitHub Actions kiểm tra rồi build image. Đổi `newTag` trong `kustomization.yaml` (và `jobs/`, `load-test/`, `load-test/verify/`) thành mã commit mới, commit lên `main`.

- **Đã cài Argo CD** (mục Argo CD bên dưới): khoảng 3 phút sau cụm tự lên bản mới, không gõ lệnh nào. Muốn ngay: `bash infra/k8s/argocd/argocd.sh refresh`. Không dùng `kubectl apply -k infra/k8s` hay sửa tay tài nguyên của sàn nữa: Argo CD đưa mọi sửa tay về đúng Git.
- **Chưa cài Argo CD:**

  ```bash
  git pull && kubectl apply -k infra/k8s
  kubectl -n san rollout status deployment/marketplace-service
  ```

Sửa khóa trong `secrets/*.env`: chạy lại `create-secrets.sh` rồi `kubectl -n san rollout restart deployment <tên>`.

## Trước buổi bảo vệ

- Mở tài liệu API: đổi `SWAGGER_ENABLED` trong `apps/config.yaml` thành `'true'` và commit lên `main` (chưa cài Argo CD thì `kubectl apply -k infra/k8s`), đợi đồng bộ rồi `kubectl -n san rollout restart deployment user-service marketplace-service payment-service approval-service`. Xong commit đổi lại.
- Flash Sale demo chỉ có tới hết ngày kế ngày nạp: chạy lại Job nạp dữ liệu sáng hôm bảo vệ (`kubectl -n san delete job seed-demo` rồi làm lại bước 5; không tạo trùng).

## Thử tải Flash Sale và bộ theo dõi

Tài liệu 20. `apps/autoscaling.yaml` (HPA marketplace 2 → 4 bản, PDB mỗi service) nằm trong `kubectl apply -k infra/k8s`. Bộ theo dõi (Prometheus, kube-state-metrics, Grafana ở `https://hktech.space/grafana/`) và Job chuẩn bị thử tải apply riêng; các bước ở `load-test/README.md`:

```bash
bash infra/k8s/monitoring/setup.sh && kubectl apply -k infra/k8s/monitoring   # lần đầu
kubectl kustomize infra/k8s/load-test | kubectl -n san apply -f -          # trước mỗi lần thử
```

Tag image của `load-test/` và `load-test/verify/` đổi cùng lúc với `kustomization.yaml`.

## Chuyển cụm đang chạy sang PostgreSQL 2 bản

Tài liệu 21. Làm một lần, sàn dừng khoảng 2–5 phút. Làm hai đợt để nếu có lỗi thì biết lỗi ở đâu:

1. **Cập nhật image trên PostgreSQL cũ trước** (bản cuối còn dùng `postgres-0` là commit `52d1f27`): sao lưu, `git fetch && git checkout 52d1f27`, `kubectl apply -k infra/k8s`, nạp lại dữ liệu demo nếu cần, mở web kiểm tra.
2. **Chuyển database:**

   ```bash
   kubectl -n san create job --from=cronjob/postgres-backup truoc-ha     # sao lưu bản cũ
   git checkout main && git pull
   kubectl apply --server-side -f https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/release-1.30/releases/cnpg-1.30.2.yaml
   kubectl -n cnpg-system rollout status deployment cnpg-controller-manager
   bash infra/k8s/data/pg-ha.sh migrate   # tạo cụm pg, tắt 4 service, chép 4 database, so số dòng, bật sàn lại
   bash infra/k8s/monitoring/setup.sh     # cấp lại quyền đọc cho Grafana trên cụm pg (nếu đã dựng bộ theo dõi)
   ```

   Script dừng ngay nếu số dòng một bảng nào đó lệch, khi đó sàn vẫn tắt và chưa trỏ sang bản mới; quay lui bằng lệnh nó in ra (bật lại 4 service trên `postgres-0`). Chạy ổn vài ngày thì tắt bản cũ: `bash infra/k8s/data/pg-ha.sh retire`.

## Diễn tập sự cố

Tài liệu 21. Chạy trên `san-master`, song song mở bảng Grafana "HK Shop: diễn tập sự cố" và chạy bài tải `load-test/drill.js` (Cloud Shell hoặc laptop, xem `load-test/README.md`). Thứ tự nên làm: A → B → D → C (C tắt máy nên làm cuối).

```bash
bash infra/k8s/drill/drill.sh start    # mốc bắt đầu
bash infra/k8s/drill/drill.sh a        # xóa một pod marketplace
bash infra/k8s/drill/drill.sh b        # tắt RabbitMQ 2 phút rồi bật lại
bash infra/k8s/drill/drill.sh d        # giết bản chính PostgreSQL
bash infra/k8s/drill/drill.sh c        # tắt máy san-worker-2 (lệnh gcloud gõ ở Cloud Shell)
bash infra/k8s/drill/drill.sh rebalance
bash infra/k8s/drill/drill.sh verify   # ĐẠT: không sự kiện kẹt, mọi đơn đã sang approval và payment
```

Đã cài Argo CD thì `drill.sh b` tự tạm tắt tự sửa (để Argo CD không bật lại RabbitMQ giữa chừng) rồi bật lại, kể cả khi bị ngắt giữa chừng.

## Argo CD

Tài liệu 23. Cụm tự đồng bộ theo thư mục `infra/k8s` và `infra/k8s/monitoring` trên nhánh `main`; ai sửa tay trên cụm thì Argo CD đưa về đúng Git. Không đụng tới Secret, operator, các Job chạy tay. Namespace, database, ổ dữ liệu không bao giờ bị Argo CD xóa.

**Cài sau khi đã chuyển sang PostgreSQL 2 bản** (mục trên; `pg-ha.sh migrate` tự dừng nếu thấy Argo CD). Chạy trên `san-master`, ở `~/hkshop`:

```bash
git pull
bash infra/k8s/argocd/argocd.sh install    # Argo CD v3.6.4 + Application hkshop, monitoring (khoảng 2–5 phút)
bash infra/k8s/argocd/argocd.sh password   # đặt mật khẩu admin (gõ ẩn)
bash infra/k8s/argocd/argocd.sh status     # cả hai Synced, cùng commit với main
```

Rồi mở `https://hktech.space/argocd`, đăng nhập `admin`. Lệnh khác:

```bash
bash infra/k8s/argocd/argocd.sh refresh        # đọc lại Git ngay sau khi commit
bash infra/k8s/argocd/argocd.sh selfheal off   # tạm cho sửa tay (nhớ: selfheal on)
bash infra/k8s/argocd/argocd.sh drift          # diễn: hạ tay approval-service, Argo CD đưa về
```

Gỡ Argo CD (sàn vẫn chạy nguyên): `kubectl -n argocd delete application hkshop monitoring && kubectl delete -k infra/k8s/argocd`.

## Cloudflare, giới hạn theo IP, tường lửa giữa các pod

Tài liệu 24. `security/network-policies.yaml` (namespace `san`) và `monitoring/network-policies.yaml`: mặc định không pod nào nhận kết nối vào, mở đúng đường cần (bảng ở tài liệu 24 mục 3). `security/rate-limit.yaml`: giới hạn theo IP đăng nhập, đăng ký, gửi mã, quên mật khẩu; chỉ có hiệu lực khi đã đi qua Cloudflare. Cả hai nằm trong `kustomization.yaml` (Argo CD tự áp).

Bật Cloudflare làm tay theo tài liệu 24 mục 4, rồi:

```bash
bash infra/k8s/security/gcp-firewall.sh cloudflare   # CLOUD SHELL: cổng 80/443 chỉ nhận từ Cloudflare (tự dừng nếu chưa qua Cloudflare)
bash infra/k8s/security/gcp-firewall.sh direct       # CLOUD SHELL: vào thẳng IP máy phải bị chặn
bash infra/k8s/security/check.sh all                 # SAN-MASTER: tường lửa giữa các pod + giới hạn theo IP, in ĐẠT/KHÔNG ĐẠT
```

Quay lui: `bash infra/k8s/security/gcp-firewall.sh open` (Cloud Shell). Thêm pod mới cần vào database, RabbitMQ, MinIO: thêm nhãn `app` của nó vào luật tương ứng trong `security/network-policies.yaml`.

## Đổi tên miền

Đường dẫn ảnh lưu kèm tên miền trong database. Đổi tên miền: sửa `apps/config.yaml`, `ingress.yaml`, sao lưu, rồi thay tiền tố `https://hktech.space/san-public/` ở các cột `shops.logo_url`, `shops.cover_url`, `product_images.url`, `reviews.images`, `banners.image_url` (và ảnh chụp trong đơn, chat).

## Lệnh hay dùng

```bash
kubectl -n san get pods -o wide                 # pod nào chạy trên máy nào
kubectl -n san logs -f deploy/marketplace-service
kubectl -n san describe pod <tên-pod>           # vì sao pod chưa chạy
kubectl -n san create job --from=cronjob/postgres-backup backup-tay   # sao lưu ngay
```

Khôi phục từ bản sao lưu (trên `san-data`, file ở `/data/backups`): `gunzip -c <file> | kubectl -n san exec -i $(kubectl -n san get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o name) -c postgres -- psql -U postgres` (luôn ghi vào bản chính; bản phụ tự chép theo).
