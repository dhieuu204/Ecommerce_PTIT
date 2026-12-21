# Thử tải Flash Sale (tài liệu 20)

200 người cùng tranh 10 suất Flash Sale trong lúc 100 người khác đang xem hàng. Kết quả phải đạt: **đúng 10 đơn giá Flash, không bán vượt số suất**, sàn vẫn mở được, marketplace tự tăng số bản.

Cần [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) trên máy chạy (laptop hoặc Cloud Shell).

## Trên máy

Nên chạy sàn bằng `pnpm app:up` (NGINX như bản thật, http://localhost:8080) rồi thêm `-e BASE_URL=http://localhost:8080` vào lệnh k6. Máy chủ dev Vite (cổng 5173) không chịu được vài trăm kết nối cùng lúc: chạy qua đó sẽ thấy nhiều lỗi mã 0 không phải do sàn (gọi thẳng marketplace cổng 3002: 10.735 yêu cầu, 0 lỗi). Trên Windows, Vite chỉ nghe IPv6: dùng `http://[::1]:5173`.

```bash
pnpm loadtest:prepare                      # 200 tài khoản loadtest… + 10 suất vào khung đang chạy; in VARIANT_ID
K6_WEB_DASHBOARD=true k6 run -e VARIANT_ID=<mã in ra> load-test/flash-sale.js
pnpm loadtest:verify                       # đối chiếu: KHÔNG BÁN VƯỢT SUẤT
k6 run load-test/cleanup.js                # tài khoản thử tự hủy đơn của mình
```

Bảng web của k6 mở ở http://localhost:5665 trong lúc chạy. Trang Phòng theo dõi: http://localhost:5173/quan-tri/flash-sale/theo-doi (đăng nhập admin).

## Trên cụm (hktech.space)

**Chạy ở: SSH `san-master`** (lần đầu, sau khi cụm đã lên bản có thử tải):

```bash
cd ~/hkshop && git pull
bash infra/k8s/monitoring/setup.sh && kubectl apply -k infra/k8s/monitoring
kubectl kustomize infra/k8s/load-test | kubectl -n san apply -f -        # tạo tài khoản thử + chuẩn bị suất
kubectl -n san logs -f job/loadtest-prepare --all-containers               # chép VARIANT_ID
```

Chuẩn bị lại (trước mỗi lần chạy, kể cả sáng hôm bảo vệ): `kubectl -n san delete job loadtest-prepare` rồi chạy lại dòng `kubectl kustomize … apply`.

**Chạy ở: Cloud Shell hoặc laptop**, mật khẩu demo và mật khẩu k6 gõ vào biến, không ghi vào file:

```bash
read -rsp 'Mat khau demo: ' P && echo; read -rsp 'Mat khau k6: ' K && echo
K6_WEB_DASHBOARD=true \
K6_PROMETHEUS_RW_SERVER_URL=https://hktech.space/prom/api/v1/write \
K6_PROMETHEUS_RW_USERNAME=k6 K6_PROMETHEUS_RW_PASSWORD="$K" \
K6_PROMETHEUS_RW_TREND_STATS='p(95),avg' \
k6 run -o experimental-prometheus-rw -e BASE_URL=https://hktech.space -e PASSWORD="$P" -e VARIANT_ID=<mã> load-test/flash-sale.js
```

Kiểm kết quả. **Chạy ở: SSH `san-master`**:

```bash
kubectl -n san delete job loadtest-verify --ignore-not-found
kubectl kustomize infra/k8s/load-test/verify | kubectl -n san apply -f -
kubectl -n san logs -f job/loadtest-verify                               # KẾT QUẢ: KHÔNG BÁN VƯỢT SUẤT
```

Dọn đơn thử. **Chạy ở: Cloud Shell hoặc laptop**: `k6 run -e BASE_URL=https://hktech.space -e PASSWORD="$P" load-test/cleanup.js`.

Sau khi bật Cloudflare (tài liệu 24), k6 đi qua Cloudflare như khách thật. Đăng nhập 200 tài khoản nằm trong mức cho phép mỗi IP (dồn tối đa 300 lần); chạy lại ngay lần hai thì chờ vài phút cho bộ đếm hồi. Cloudflare thách thức (challenge) máy chạy k6 thì thêm luật WAF "Skip" cho IP máy đó trên trang Cloudflare.

## Xem trong lúc chạy

| Màn                                                                | Thấy gì                                                                                                  |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Bảng k6 (localhost:5665 trên máy chạy k6)                          | Người dùng ảo, yêu cầu/giây, p95, lỗi; xuất báo cáo HTML khi xong                                        |
| Grafana `https://hktech.space/grafana/`                            | Số bản marketplace tự tăng, CPU từng pod, suất còn lại, đơn mỗi phút, sự kiện chờ gửi, pod trên từng máy |
| Phòng theo dõi `https://hktech.space/quan-tri/flash-sale/theo-doi` | Suất còn lại 10 → 0, đơn giá Flash, đơn giá thường, ô "Không vượt suất"                                  |
| `kubectl -n san get pods -w`                                       | Pod marketplace mới được dựng                                                                            |

## Tải đều khi diễn tập sự cố (tài liệu 21)

`drill.js` tạo tải nhẹ và đều: 20 người xem hàng, 6 đơn COD mỗi phút. Mặc định 15 phút, kéo dài bằng `-e DURATION=60m`; sản phẩm thử phải còn đủ hàng (60 phút cần 360 cái, `prepare` chỉ bảo đảm 200). Cả hai bài tự tắt email đơn mua của tài khoản thử; email của chủ shop thử tắt tay ở Hồ sơ. Cần đã chạy Job `loadtest-prepare` (tài khoản thử, `VARIANT_ID`). Trong lúc chạy, làm các kịch bản bằng `infra/k8s/drill/drill.sh` (xem `infra/k8s/README.md`, mục Diễn tập sự cố).

**Chạy ở: Cloud Shell hoặc laptop**:

```bash
read -rsp 'Mat khau demo: ' P && echo; read -rsp 'Mat khau k6: ' K && echo
K6_PROMETHEUS_RW_SERVER_URL=https://hktech.space/prom/api/v1/write \
K6_PROMETHEUS_RW_USERNAME=k6 K6_PROMETHEUS_RW_PASSWORD="$K" \
k6 run -o experimental-prometheus-rw -e BASE_URL=https://hktech.space -e PASSWORD="$P" -e VARIANT_ID=<mã> load-test/drill.js
k6 run -e BASE_URL=https://hktech.space -e PASSWORD="$P" -e BUYERS=20 load-test/cleanup.js   # dọn đơn thử sau khi verify
```

Cuối bài k6 in `drill_orders` (đơn đặt được) và `drill_failed_orders` (đơn hỏng giữa chừng, thường rơi vào vài giây lúc đổi bản chính PostgreSQL hoặc lúc cụm chưa biết máy đã tắt). Xem trên Grafana bảng "HK Shop: diễn tập sự cố".
