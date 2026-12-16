# Quyết định: Cloudflare, giới hạn theo IP, tường lửa giữa các pod (việc 6 của "chứng minh trước hội đồng")

Chủ đồ án chốt ngày 04/12/2026 qua bảng câu hỏi. Mục tiêu: bảo vệ sàn theo nhiều lớp, mỗi lớp chứng minh được bằng lệnh.

| Lớp | Chặn cái gì | Ở đâu |
| --- | --- | --- |
| 1. Cloudflare (proxy) | DDoS, ẩn IP máy, có IP thật của khách | Trang Cloudflare (làm tay) |
| 2. Tường lửa Google Cloud | Cổng 80/443 chỉ nhận từ Cloudflare, không ai đánh thẳng vào IP máy | `security/gcp-firewall.sh` (Cloud Shell) |
| 3. Giới hạn theo IP (Traefik) | Dò mật khẩu, spam đăng ký / gửi mã | `security/rate-limit.yaml` |
| 4. NetworkPolicy | Pod bị chiếm không với được database, RabbitMQ... | `security/network-policies.yaml`, `monitoring/network-policies.yaml` |
| 5. Ứng dụng (đã có) | Khóa tài khoản 15 phút sau 5 lần sai, giới hạn gửi mã email, trợ lý AI giới hạn câu/ngày | 4 service |
| 6. Kho ảnh công khai (Traefik, 15/12/2026) | Tệp giả ảnh chạy script trên tên miền sàn (XSS) | `ingress.yaml` (IngressRoute `public-images`), mục 7 |

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Cloudflare | **Proxy qua Cloudflare (gói miễn phí) + khóa tường lửa Google Cloud** chỉ nhận cổng 80/443 từ dải IP của Cloudflare. |
| 2 | Giới hạn theo IP | **Traefik, chỉ đường nhạy cảm:** đăng nhập mỗi IP 20 lần/phút, dồn tối đa 300 (đủ cho bài thử tải đăng nhập 200 tài khoản từ một máy); đăng ký, xác minh email, gửi lại mã, quên/đặt lại mật khẩu mỗi IP 5 lần/phút, dồn tối đa 10. Trang khác không giới hạn. Nằm trong Git, Argo CD quản lý. |
| 3 | NetworkPolicy | **Chặn chiều vào mặc định**, mở đúng đường cần; chiều ra Internet để nguyên (VNPay, GHN, Gemini, Gmail, Google đổi IP thường xuyên). |
| 4 | Chứng minh | **Script kiểm** `security/check.sh`: pod lạ thử nối vào từng thành phần, đúng thành phần thì vào được, gọi liên tục tới khi bị 429; in ĐẠT/KHÔNG ĐẠT. |

## 2. Điểm Claude tự quyết (chủ đồ án có thể đổi)

1. **Vì sao cần Cloudflare mới chặn được theo IP:** ServiceLB trên `san-master` chuyển yêu cầu sang Traefik ở 2 worker và đổi IP nguồn thành IP máy, nên Traefik không thấy IP khách. Cloudflare gắn IP thật vào header `CF-Connecting-IP`; tường lửa chỉ nhận từ Cloudflare nên header này không giả được. Cách khác (Traefik chạy trên `san-master` bằng mạng của máy) là đổi kiến trúc, không làm.
2. **Giới hạn chỉ áp cho yêu cầu có header `CF-Connecting-IP`** (IngressRoute của Traefik có điều kiện header). Lý do: Traefik gom mọi yêu cầu thiếu header vào một bộ đếm chung; nếu áp luôn thì trong lúc chưa bật Cloudflare, cả sàn chung 20 lần đăng nhập/phút. Khi đã bật Cloudflare và khóa tường lửa, mọi yêu cầu đều có header nên không né được.
3. **Đăng ký, xác minh, gửi mã, quên, đặt lại mật khẩu chung một bộ đếm mỗi IP.** Mỗi bản Traefik (2 bản) đếm riêng nên mức thật tối đa gấp đôi; đủ chặn dò hàng loạt, không cần Redis cho Traefik.
4. **Traefik trả 429 không có thân JSON**, nên web đổi thành lỗi `RATE_LIMITED` với câu "Bạn thao tác quá nhanh. Đợi một phút rồi thử lại." (`apps/web/src/lib/api.ts`, có test). 429 do ứng dụng trả (mã riêng như `RESEND_TOO_SOON`) giữ nguyên.
5. **NetworkPolicy theo nhãn `app`.** Job sao lưu, nạp dữ liệu demo, chuẩn bị/kiểm thử tải được gắn thêm nhãn `app` để vào được database, MinIO. Thêm pod mới cần vào database thì thêm nhãn của nó vào luật.
6. **Mở cho cert-manager**: pod xác minh tên miền khi gia hạn chứng chỉ (khoảng 2 tháng một lần) phải nhận được Traefik ở cổng 8089, ở cả `san` và `monitoring`. Quên luật này thì chứng chỉ hết hạn sau 90 ngày mà không ai biết.
7. **Mở cho CloudNativePG**: operator vào cổng 8000 của PostgreSQL (hỏi tình trạng, ra lệnh đổi bản chính); 2 bản PostgreSQL vào nhau tự do (sao chép, dựng bản phụ).
8. **Namespace `argocd` không thêm luật**: Argo CD có sẵn NetworkPolicy của riêng nó.
9. **Tường lửa của k3s (kube-router) từ chối ngay** (ECONNREFUSED) chứ không im lặng bỏ gói; `check.sh` coi cả hai là bị chặn. Cùng cổng đó từ đúng pod thì mở, nên bị từ chối là do tường lửa chứ không phải service tắt.
10. **Script khóa tường lửa tự dừng nếu chưa thấy header `cf-ray`** (chưa đi qua Cloudflare), vì khóa lúc đó là tắt sàn với mọi người.

## 3. Đường được mở (mọi đường khác bị chặn)

| Đích | Ai được vào |
| --- | --- |
| `web` :80 | Traefik |
| 4 service :3001–3004 | `web`, 4 service (gọi REST lẫn nhau) |
| PostgreSQL :5432 | 4 service, Job `postgres-backup`, `seed-demo`, `loadtest-prepare`, `loadtest-verify`; Grafana (tài khoản chỉ đọc) |
| PostgreSQL (mọi cổng) | 2 bản PostgreSQL với nhau, Job của CloudNativePG |
| PostgreSQL :8000 / :9187 | Operator CloudNativePG / Prometheus |
| RabbitMQ :5672 | 4 service |
| Redis :6379 | Chỉ `marketplace-service` (Socket.IO) |
| MinIO :9000 | Traefik (`/san-public`), `marketplace-service`, `payment-service`, Job nạp dữ liệu và thử tải |
| Grafana :3000 | Traefik |
| Prometheus :9090 | Traefik (k6 gửi số liệu, có Basic Auth), Grafana |
| kube-state-metrics :8080 | Prometheus |
| Pod cert-manager :8089 | Traefik |

## 4. Bật Cloudflare (chủ đồ án làm tay, khoảng 15 phút)

`hktech.space` đã dùng DNS của Cloudflare từ 26/11/2026 (gói Free), bản ghi đang để **DNS only** (đám mây xám) trong lúc dựng cụm (nhật ký triển khai, giai đoạn 2). Không phải đổi nameserver; chỉ cần bật proxy và chỉnh vài mục:

1. Mở trang Cloudflare của `hktech.space`.
2. **DNS:** bản ghi `A` `hktech.space` (IP tĩnh `san-ip`): đổi **Proxy status** sang **Proxied** (đám mây cam).
3. **SSL/TLS → Overview: Full (strict)** (máy đã có chứng chỉ Let's Encrypt thật). **Edge Certificates: Always Use HTTPS: Off** (Traefik đã tự chuyển HTTPS; để Off cho đường gia hạn chứng chỉ qua HTTP đi thẳng).
4. **Security → Bots: Bot Fight Mode: Off.** Bật sẽ chặn thông báo thanh toán của VNPay (IPN), webhook GHN và bài thử tải k6.
5. Chờ 1–2 phút. Kiểm (Cloud Shell): `curl -sI https://hktech.space | grep -i cf-ray` phải có dòng `cf-ray`.
6. Khóa tường lửa (Cloud Shell, ở thư mục repo): `bash infra/k8s/security/gcp-firewall.sh cloudflare`, rồi `bash infra/k8s/security/gcp-firewall.sh direct` phải báo ĐẠT.
7. Kiểm toàn bộ (SSH `san-master`, `~/hkshop`): `bash infra/k8s/security/check.sh all`.

**Lưu ý sau khi bật:**

- **Sau mức 2 (tài liệu 25):** IP công khai nằm ở Network Load Balancer, máy nhận khách là 2 worker (nhãn mạng `san-ingress`). `gcp-firewall.sh` vẫn đổi đúng luật `san-allow-web`; luật `san-allow-lb-health` (cho máy kiểm sức khỏe của Google) phải để nguyên, khóa nó là Load Balancer coi cả 2 worker là chết.

- **Bài thử tải đi qua Cloudflare.** Nếu Cloudflare thách thức (challenge) k6: trên trang Cloudflare thêm luật **Security → WAF → Custom rules: Skip** cho IP máy chạy k6 (không ghi IP vào Git).
- Gói miễn phí của Cloudflare hỗ trợ WebSocket (chat) và tải lên dưới 100 MB (ảnh). Bật xong thì thử lại tay: chat, trợ lý AI (trả dần từng đoạn), thanh toán VNPay sandbox, tải ảnh sản phẩm.
- **Quay lui:** `bash infra/k8s/security/gcp-firewall.sh open` (Cloud Shell), rồi trên Cloudflare đổi bản ghi về **DNS only** (đám mây xám). Phải mở tường lửa trước khi tắt proxy, nếu không sàn sẽ không vào được.

## 5. Đã thử trên cụm k3s 4 máy trong Docker (04/12/2026)

Cùng phiên bản k3s v1.37.2, cùng nhãn và taint như cụm thật; NetworkPolicy bật ngay từ đầu.

- Toàn bộ sàn dựng lên bình thường dưới tường lửa: 2 bản PostgreSQL sao chép đồng bộ (`streaming`, `quorum`), 4 service, web, RabbitMQ, Redis, MinIO đều Ready (kubelet kiểm tra sống không bị chặn).
- `check.sh firewall`: **19/19 ĐẠT**. Pod lạ bị chặn ở cả 9 thành phần; `user-service` vào được PostgreSQL, RabbitMQ, `marketplace-service` nhưng không vào được Redis, MinIO; `marketplace-service` vào được Redis, MinIO; `web` gọi được service; trang `/` và JWKS qua Traefik trả 200.
- **Giết bản chính PostgreSQL dưới tường lửa:** bản phụ lên thay sau **22 giây** (bằng lúc chưa có tường lửa, tài liệu 21), cụm về 2/2, service nối lại được.
- Bộ theo dõi: Prometheus lấy được số liệu của cả 2 bản PostgreSQL, kube-state-metrics, 4 máy; Grafana nối được 4 database và Prometheus; `/grafana` qua Traefik trả 200; `/prom/api/v1/write` vẫn bắt mật khẩu (401).
- Giới hạn theo IP (giả header Cloudflare): IP A gọi "quên mật khẩu" lần 11 bị 429, IP B vẫn qua; đăng nhập đếm riêng (40 lần liền vẫn qua); trang thường không giới hạn; yêu cầu không có header không bị giới hạn.
- Chưa thử được: Cloudflare thật, tường lửa Google Cloud, gia hạn chứng chỉ (cụm thử không có cert-manager; đã mở đúng nhãn pod của cert-manager).

## 6. Thứ tự trên cụm thật

NetworkPolicy và giới hạn theo IP nằm trong `infra/k8s` nên đi cùng lần apply chuyển PostgreSQL 2 bản (`data-ha.sh migrate`) hoặc Argo CD tự áp. Cloudflare và tường lửa Google Cloud làm sau, theo mục 4.

**Quay lui về PostgreSQL cũ** (`postgres-0`) sau khi đã có NetworkPolicy: `postgres-0` không nằm trong luật nên service không vào được; xóa luật trước (`kubectl -n san delete networkpolicy --all`; đã cài Argo CD thì tạm tắt tự sửa).

## 7. Sau kiểm thử xâm nhập (15/12/2026)

Kiểm thử xâm nhập (báo cáo mục 4.5.2) ghi 12 phát hiện, gộp thành 8 mục BM-01..BM-08. Chủ đồ án chốt 15/12/2026: sửa trước buổi bảo vệ, riêng BM-04 giữ nguyên (chấp nhận rủi ro); BM-02 sửa từ 17/12/2026.

**BM-01 (cao): XSS qua kho ảnh.** Ứng dụng nhận diện ảnh qua vài byte đầu, nên tệp giả ảnh có chứa HTML vẫn được lưu vào bucket công khai. MinIO lại cho người gọi tự đặt kiểu nội dung, tên tệp tải về qua tham số `response-*` (chuẩn S3, không phân biệt hoa thường, không cần đăng nhập), và kho ảnh nằm cùng tên miền với sàn. Sửa ở Traefik, IngressRoute `public-images` trong `ingress.yaml` (`/san-public/` tách khỏi Ingress `san`):

- Đường dẫn ảnh có tham số bị chuyển (302) về đúng đường dẫn đó không kèm tham số, nên luôn nhận ảnh với kiểu nội dung lưu lúc tải lên. Không lọc theo tên tham số vì MinIO nhận cả `Response-Content-Type` viết hoa (đã thử), luật `QueryRegexp` của Traefik thì phân biệt hoa thường. Sàn không gắn tham số nào vào đường dẫn ảnh.
- Mọi ảnh trả về kèm `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` (như raw.githubusercontent.com) và `X-Content-Type-Options: nosniff`: mở thẳng đường dẫn cũng không chạy được script. Thẻ `<img>` vẫn hiện ảnh bình thường.
- Đã chạy thử bằng Traefik v3.5 trong Docker nối MinIO ở máy: ảnh 200 `image/webp` kèm CSP; tham số viết thường, viết hoa, mã hóa `%2D`, lẫn với tham số khác đều bị chuyển về ảnh. Đối chứng: gọi thẳng MinIO với `?response-content-type=text/html` trả `text/html`.
- Kiểm trên cụm: `bash infra/k8s/security/check.sh images` (cũng nằm trong `all`). Bỏ hai lớp chặn thì script báo 4 KHÔNG ĐẠT (đã thử).


**BM-02 (trung bình): người ngoài cố tình khóa đăng nhập của người khác.** Chủ đồ án đổi ý 17/12/2026 (báo cáo ghi đếm theo tài khoản và địa chỉ IP): user-service đếm sai mật khẩu theo cặp tài khoản + IP ở bảng `login_failures` (khóa chính ghép user_id, ip). Vẫn sai 5 lần khóa 15 phút (tài liệu 02), nhưng chỉ khóa IP đã nhập sai; chủ tài khoản ở IP khác vẫn đăng nhập được. IP lấy từ header `CF-Connecting-IP` (chỉ Cloudflare vào được cụm và Cloudflare luôn ghi đè header này), chạy ở máy thì dùng IP kết nối. Đăng nhập đúng xóa dòng của IP đó; đặt lại mật khẩu, đăng nhập Google, admin mở khóa tài khoản xóa mọi dòng của tài khoản. Kết hợp giới hạn theo IP ở Traefik (mục 1). Cột cũ `users.failed_logins`, `login_locked_until` không còn dùng, giữ lại để pod bản cũ chạy được trong lúc thay, bỏ ở migration sau.

**BM-04 (thấp): thông báo đăng nhập, đăng ký khác nhau giữa email có và chưa có tài khoản.** Chấp nhận rủi ro để thông báo rõ ràng cho người dùng; dò email bị giới hạn theo IP (mục 1).

**BM-06 (thấp): body quá lớn, số vượt giới hạn trả 500.** Sửa ở ứng dụng: body quá 100 KB trả 413, JSON hỏng trả 400 (bộ lọc lỗi chung), mọi trường số của DTO có giới hạn trên `MAX_DB_INT`, `page` tối đa 1.000.000 (`packages/nest-common/README.md` mục 2).

**BM-07 (thấp): API thiếu Cache-Control.** Mọi phản hồi API mặc định kèm `Cache-Control: no-store` (`setupApp`); API công khai đã khai cách lưu riêng (danh mục, địa giới) giữ nguyên.

**BM-03, BM-05, BM-08: chủ đồ án làm trên trang Cloudflare** (không đổi code, không lên bản):

1. **BM-03, Argo CD và Grafana sau Cloudflare Access.** Zero Trust (lần đầu chọn tên nhóm và gói Free; Cloudflare có thể hỏi phương thức thanh toán dù gói 0 đồng) → Access → Applications → Add an application → Self-hosted. Tên "HK Shop: quản trị hạ tầng"; thêm 2 đường: `hktech.space` + đường `argocd`, `hktech.space` + đường `grafana`. Policy: Allow, Include → Emails: email của chủ đồ án (thêm email thành viên nếu cần). Đăng nhập bằng One-time PIN (mặc định). Kiểm bằng cửa sổ ẩn danh: mở `https://hktech.space/argocd` phải hiện trang đăng nhập của Cloudflare. Không thêm `/prom` (k6 gửi số liệu vào `/prom/api/v1/write`, đã có Basic Auth). Lệnh `argocd` trên máy thì dùng `kubectl port-forward` thay cho tên miền.
2. **BM-05, TLS và HSTS.** SSL/TLS → Edge Certificates: **Minimum TLS Version: TLS 1.2**; **HTTP Strict Transport Security: Enable**, Max-Age 6 tháng, không áp cho tên miền con, không Preload, bật No-Sniff. Kiểm: `openssl s_client -connect hktech.space:443 -tls1_1` phải không bắt tay được; `curl -sI https://hktech.space | grep -i strict-transport` có dòng.
3. **BM-05, tên miền www.** DNS: bản ghi `CNAME www → hktech.space`, Proxied (có rồi thì để nguyên). Rules → Redirect Rules → tạo luật: Hostname equals `www.hktech.space` → Dynamic redirect `concat("https://hktech.space", http.request.uri.path)`, 301, giữ query string. Chứng chỉ của Cloudflare phủ sẵn `www` nên không còn lỗi 526. Kiểm: `curl -sI https://www.hktech.space` trả 301 về `https://hktech.space/`.
4. **BM-08, WAF.** Security → WAF → Managed rules: bật (Deploy) **Cloudflare Free Managed Ruleset**. Bật xong thử lại tay: thanh toán VNPay sandbox (IPN về được), chat, tải ảnh, trang Thử GHN. Nếu chặn k6 lúc thử tải thì dùng luật Skip theo IP như mục 4. Tài khoản demo giữ tới sau buổi bảo vệ rồi xóa hoặc đổi mật khẩu.
