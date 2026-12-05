# Quyết định: Argo CD, cụm tự đồng bộ theo Git (việc 5 của "chứng minh trước hội đồng")

Chủ đồ án chốt ngày 04/12/2026 qua bảng câu hỏi. Mục tiêu: **Git là nguồn sự thật duy nhất của cụm**. Muốn đổi gì trên cụm (lên bản mới, sửa cấu hình) thì commit vào `main`; Argo CD tự đưa cụm về đúng Git, ai sửa tay trên cụm thì bị đưa về. Hết bước `kubectl apply` gõ tay, và luôn trả lời được câu "cụm đang chạy đúng commit nào".

Argo CD là dự án CNCF đã tốt nghiệp (graduated). Trên OpenShift, nó chính là thành phần của **OpenShift GitOps**.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Argo CD quản lý gì | **Sàn và bộ theo dõi**: 2 Application, `hkshop` (thư mục `infra/k8s`) và `monitoring` (`infra/k8s/monitoring`). Không quản lý: Secret (tạo bằng script, không nằm trong Git), operator CloudNativePG, cert-manager, các Job chạy một lần (`jobs/`, `load-test/`). |
| 2 | Lên bản mới thế nào | **Vẫn commit đổi `newTag`** như trước (có lịch sử, có người duyệt). Argo CD tự apply, khoảng 3 phút sau khi commit (gọi `argocd.sh refresh` thì ngay). Không cho CI tự đẩy vào `main`, không thêm Argo CD Image Updater. |
| 3 | Tự sửa (self-heal) | **Bật**, kèm tự đồng bộ và xóa thứ đã bỏ khỏi Git (prune). Diễn tập B tắt RabbitMQ bằng tay, nên `drill.sh b` tạm tắt tự sửa rồi bật lại, kể cả khi bị ngắt giữa chừng. |
| 4 | Giao diện | **`https://hktech.space/argocd`** qua Traefik, chứng chỉ cert-manager như `/grafana`. Chỉ tài khoản admin; mật khẩu đặt bằng `argocd.sh password`, không nằm trong Git. |

## 2. Điểm Claude tự quyết (chủ đồ án có thể đổi)

1. **Argo CD v3.6.4** (bản ổn định mới nhất, ra 02/12/2026), cài từ file gốc trên GitHub của Argo CD, ghim phiên bản; `infra/k8s/argocd/kustomization.yaml` chỉ sửa vài chỗ.
2. **Gọn cho máy nhỏ:** tắt đăng nhập qua Google/GitHub (dex), gửi thông báo, ApplicationSet. Còn 4 pod: application-controller, repo-server, server, redis. Đo trên cụm thử: **khoảng 230 MB RAM** tổng. Không đặt trên `san-master` (máy 4 GB đã chạy bộ điều khiển k3s, Traefik, Prometheus, Grafana); taint sẵn có tự đẩy Argo CD sang 2 worker.
3. **So khác biệt phía máy chủ (server-side diff) và áp dụng phía máy chủ:** trường do operator, HPA hay Kubernetes tự điền (CloudNativePG `Cluster`, PV đã gắn ổ, số bản marketplace do HPA quyết) không bị tính là lệch. Trên cụm thử, cả 2 Application **Synced** ngay lần đầu và giữ nguyên, không đồng bộ lặp.
4. **Nhận lại cụm đang chạy, không dựng lại:** lần đồng bộ đầu Argo CD chỉ gắn nhãn theo dõi lên tài nguyên đã apply bằng `kubectl`; trên cụm thử không pod nào bị thay (mỗi Deployment vẫn một ReplicaSet).
5. **Không bao giờ tự xóa dữ liệu:** namespace `san`, 3 PV, StorageClass, cụm PostgreSQL, 4 Database, StatefulSet RabbitMQ và MinIO mang nhãn `Prune=false,Delete=false` (patch cuối `infra/k8s/kustomization.yaml`). Lỡ xóa chúng khỏi Git hay xóa Application thì Argo CD cũng không xóa trên cụm. Application **không có finalizer**: xóa Application chỉ ngừng đồng bộ, sàn vẫn chạy.
6. **Application không tự quản lý chính nó** (không dùng app-of-apps): `applications.yaml` apply bằng script. Nhờ vậy tạm tắt tự sửa bằng `kubectl patch` không bị Argo CD đè lại.
7. **Thứ tự trên cụm thật:** chuyển PostgreSQL 2 bản (tài liệu 21, `data-ha.sh migrate`) **trước**, cài Argo CD **sau**. `migrate` tắt 4 service bằng tay; Argo CD đang chạy sẽ bật lại ngay. Script `migrate` tự dừng nếu thấy Argo CD đã cài.
8. **Thêm một chứng chỉ Let's Encrypt** (`hktech-space-tls-argocd`) vì Ingress chỉ đọc Secret cùng namespace. Cùng tên miền nay có 3 chứng chỉ, dưới giới hạn 5 chứng chỉ trùng mỗi tuần của Let's Encrypt; đừng xóa rồi tạo lại nhiều lần trong một tuần.
9. **Trong kịch bản C** (tắt `san-worker-2`): nếu application-controller của Argo CD nằm trên máy đó thì Argo CD tạm ngừng tới khi máy bật lại (StatefulSet không được dựng chỗ khác khi máy chỉ mất liên lạc). Sàn không bị ảnh hưởng; chỉ là trong lúc đó không tự sửa.

## 3. Sau khi cài, cách làm việc đổi thế nào

| Việc | Trước | Sau |
| --- | --- | --- |
| Lên bản mới | Commit đổi tag, SSH vào `san-master`, `git pull && kubectl apply -k infra/k8s` | Commit đổi tag lên `main`. Hết. |
| Sửa cấu hình (ConfigMap, số bản, giới hạn RAM) | Sửa file, `kubectl apply` | Commit lên `main`. Sửa tay trên cụm sẽ bị đưa về. |
| Bật Swagger trước buổi bảo vệ | Sửa file, apply, rollout restart | Commit `SWAGGER_ENABLED: 'true'`, đợi đồng bộ, rollout restart; xong commit đổi lại |
| Đổi khóa trong Secret | `create-secrets.sh`, rollout restart | Không đổi (Secret ngoài Git) |
| Nạp dữ liệu demo, thử tải | `kubectl kustomize ... \| kubectl apply -f -` | Không đổi (Job chạy tay) |
| Xem cụm chạy commit nào | Đọc tag image trong pod | Giao diện `/argocd` hoặc `argocd.sh status` |

## 4. Diễn trước hội đồng

1. Mở `https://hktech.space/argocd`: cây tài nguyên của sàn, commit đang chạy, trạng thái Synced/Healthy.
2. `bash infra/k8s/argocd/argocd.sh drift`: hạ tay `approval-service` từ 2 xuống 1 bản, Argo CD đưa về 2. Trên cụm thử: **3 giây**.
3. (Nếu có bản mới) commit đổi tag, `argocd.sh refresh`, xem Argo CD thay dần từng pod trên giao diện.

## 5. Đã thử trên cụm k3s 4 máy trong Docker (04/12/2026)

Cùng phiên bản k3s v1.37.2 và cùng nhãn, taint như cụm thật; sàn apply bằng `kubectl` trước (giống cụm đang có), rồi cài Argo CD.

- Cài và tạo 2 Application: Synced ở commit `main`, không pod nào bị thay, không đồng bộ lặp; `Cluster` CloudNativePG và PV không bị báo lệch.
- `drift`: đưa về sau 3 giây.
- `drill.sh b 40`: suốt lúc tắt, RabbitMQ giữ 0 bản (tự sửa đã tắt); bật lại xong thì tự sửa bật lại, cụm Synced. Ngắt `drill.sh b` giữa chừng: tự sửa vẫn được bật lại và Argo CD tự đưa RabbitMQ về 1 bản (lần thử đầu lộ lỗi bash không chạy trap EXIT khi bị tín hiệu giết, đã sửa).
- `/argocd` qua Traefik: trang và API trả lời (`v3.6.4`), `base href` đúng `/argocd/`; trang sàn ở `/` không đổi.
- `password`: mật khẩu đúng đăng nhập được, sai bị từ chối (401), mật khẩu ban đầu Argo CD tự sinh đã xóa; nhập hai lần khác nhau thì dừng.
- Chưa thử được trên cụm thử: nhãn `Prune=false` (cụm thử đồng bộ từ `main`, lúc đó chưa có nhãn này); đã kiểm bằng `kubectl kustomize` rằng đúng 12 tài nguyên nhận nhãn và không gì khác đổi.

## 6. Thành phần

| Thành phần | Nơi |
| --- | --- |
| Cài Argo CD (bản gốc + phần sửa), đường vào `/argocd` | `infra/k8s/argocd/kustomization.yaml`, `namespace.yaml`, `ingress.yaml` |
| 2 Application | `infra/k8s/argocd/applications.yaml` |
| Script: install, password, status, refresh, selfheal, drift | `infra/k8s/argocd/argocd.sh` |
| Nhãn chống xóa dữ liệu | patch cuối `infra/k8s/kustomization.yaml` |
| Diễn tập B tạm tắt tự sửa | `infra/k8s/drill/drill.sh` |
| `migrate` dừng nếu Argo CD đã cài | `infra/k8s/data/data-ha.sh` |
