# HK Shop: sàn thương mại điện tử nhiều gian hàng

HK Shop là sàn thương mại điện tử chuyên đồ điện tử (điện thoại, máy tính bảng, laptop, màn hình và PC, gaming, đồng hồ, âm thanh, phụ kiện), nhiều gian hàng cùng bán. Hệ thống có đủ vòng đời mua, bán và vận hành: đăng ký, mở gian hàng, đăng sản phẩm, giỏ hàng, voucher, Flash Sale, đặt hàng nhiều gian hàng một lần, thanh toán VNPay hoặc COD, giao hàng qua GHN, trả hàng, khiếu nại, chat, thông báo, đánh giá, ví người bán, rút tiền, cộng tác viên bán hàng và trợ lý AI tư vấn mua hàng.

Sản phẩm của đồ án tốt nghiệp, không nhằm mục đích thương mại. VNPay và GHN chạy ở môi trường thử nghiệm của đối tác, không phát sinh giao dịch thật.

**Bản chạy thật:** https://hktech.space

## Kiến trúc

Bốn service backend và một frontend. Mỗi service có database riêng, gọi nhau bằng REST khi cần kết quả ngay và trao đổi sự kiện qua RabbitMQ khi không cần chờ.

| Thư mục                        | Nội dung                                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| `apps/web`                     | React 19 + Vite + Tailwind CSS + shadcn/ui; ba khu: mua hàng, Kênh người bán, Quản trị         |
| `services/user-service`        | Tài khoản, đăng nhập (JWT, Google), hồ sơ, sổ địa chỉ, quyền quản trị                          |
| `services/marketplace-service` | Gian hàng, sản phẩm, tồn kho, tìm kiếm, giỏ, voucher, đơn hàng, GHN, trả hàng, chat, trợ lý AI |
| `services/payment-service`     | VNPay, hoàn tiền, ví người bán và cộng tác viên, đối soát, chi trả                             |
| `services/approval-service`    | Lưu quyết định duyệt: gian hàng, cộng tác viên, kiểm tra đơn, khiếu nại, rút tiền, vi phạm     |
| `packages/shared`              | Kiểu dữ liệu dùng chung giữa web và service (quyền, JWT, lỗi, sự kiện)                         |
| `packages/nest-common`         | Nền tảng chung của 4 service: kiểm đăng nhập và quyền, lỗi, phân trang, outbox/inbox, nhật ký  |
| `infra/`                       | Docker Compose khi chạy ở máy; Kubernetes (k3s) trên Google Cloud                              |
| `docs/`                        | Kế hoạch, quyết định thiết kế, tài liệu API và sự kiện, sơ đồ, lược đồ dữ liệu, triển khai     |

Công nghệ: Node.js 22, TypeScript, NestJS 11, Prisma 6, PostgreSQL 16, RabbitMQ, Redis (Socket.IO), MinIO, Google Gemini API.

Triển khai: cụm k3s 8 máy trên Google Cloud (3 máy điều khiển, 2 worker, 3 máy dữ liệu), PostgreSQL, RabbitMQ, MinIO mỗi thứ 3 bản; GitHub Actions build image khi code vào `main`, Argo CD tự đồng bộ cụm theo Git; Cloudflare đứng trước. Chi tiết: [`infra/k8s/README.md`](infra/k8s/README.md), [`docs/trien-khai`](docs/trien-khai).

## Chạy trên máy

Cần: Node.js 22, pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
cp .env.example .env
pnpm infra:up                  # PostgreSQL, RabbitMQ, Redis, MinIO, Mailpit

# mỗi service một file .env
for s in services/*; do cp $s/.env.example $s/.env; done
node scripts/gen-jwt-key.mjs   # dán dòng in ra vào JWT_PRIVATE_KEY trong services/user-service/.env

pnpm db:migrate                # tạo bảng trong 4 database
pnpm dev                       # 4 service (cổng 3001–3004) + web (http://localhost:5173)
```

Kiểm tra: `http://localhost:3001/health` trả `{"status":"ok","service":"user-service"}`. Tài liệu API của từng service ở `http://localhost:<cổng>/api/<service>/v1/docs`.

| Công cụ               | Địa chỉ                                    |
| --------------------- | ------------------------------------------ |
| Web                   | http://localhost:5173                      |
| RabbitMQ              | http://localhost:15672 (san / san)         |
| MinIO                 | http://localhost:9001 (minio / minio12345) |
| Hộp thư giả (Mailpit) | http://localhost:8025                      |

### Dữ liệu demo

Sau khi 4 service đã chạy ít nhất một lần:

```bash
pnpm seed:demo
```

Lệnh nạp bộ danh mục đồ điện tử, 14 gian hàng ở Hà Nội, TP.HCM, Đà Nẵng với gần 200 sản phẩm có phân loại, voucher, Flash Sale và hơn 1.700 đơn cũ kèm đánh giá. Chạy lại không tạo trùng.

Tài khoản demo ở máy, mật khẩu `demo12345`:

- Quản trị: `admin@example.com` (đủ 4 bộ quyền).
- Người mua: `buyer@example.com`; `khach01@` … `khach20@example.com` (đã có đơn và đánh giá).
- Người bán: `taoxanh@`, `galaxyhub@`, `saoviet@`, `phophukien@`, `laptopbk@`, `gearzone@`, `amthanhviet@`, `maycugiatot@`, `dongho24h@`, `didongmientrung@`, `minhphat@`, `phuongnam@`, `thudo@`, `nhatlong@example.com`.

Tài khoản thử trên https://hktech.space dùng mật khẩu riêng, nhóm cung cấp khi cần.

Nguồn dữ liệu demo: tên, giá, phân loại, thông số lấy từ thegioididong.com và fptshop.com.vn; ảnh sản phẩm là ảnh của hãng hoặc của FPT Shop, chỉ dùng cho đồ án. Logo 14 gian hàng là chữ viết tắt trên nền màu, tự tạo.

### Chế độ mô phỏng

Chưa điền khóa đối tác vào `.env` thì hệ thống tự chạy ở chế độ **mô phỏng** và ghi rõ trên giao diện:

- VNPay: bấm Thanh toán mở cổng mô phỏng. Cách bật VNPay sandbox: [`services/payment-service/README.md`](services/payment-service/README.md).
- GHN: vận đơn mô phỏng, các mốc giao hàng đẩy bằng API `/admin/carrier-simulator`.
- Email: gửi vào hộp thư giả Mailpit.
- Trợ lý AI: để trống `GEMINI_API_KEY` thì nút Trợ lý tự ẩn.

Cách lấy khóa thật (VNPay, GHN, Gmail, Google): [`docs/trien-khai/02-tich-hop-doi-tac.md`](docs/trien-khai/02-tich-hop-doi-tac.md). Kiểm khóa dùng được không: `pnpm check:integrations`.

Các mốc thời gian (hạn thanh toán, hạn xác nhận, hạn trả hàng…) đổi được ở Quản trị › Cấu hình chính sách, tiện cho việc thử hết hạn nhanh.

## Chạy cả hệ thống trong Docker

Chạy 4 service và web đóng gói sẵn, giống bản triển khai:

```bash
cp .env.example .env
for s in services/*; do [ -f $s/.env ] || cp $s/.env.example $s/.env; done
node scripts/gen-jwt-key.mjs >> services/user-service/.env
pnpm app:up                    # build image rồi bật hạ tầng + 4 service + web
```

Mở http://localhost:8080. Mỗi service tự áp migration khi khởi động. Tắt: `pnpm app:down`.

## Kiểm thử

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

- `pnpm test`: test đơn vị và test API của từng service, chạy với PostgreSQL thật (database `_test` riêng).
- `pnpm test:e2e`: đi một vòng thật qua cả 4 service (đặt đơn COD, giao hàng mô phỏng, hoàn tất, thông báo, đánh giá, chat realtime, báo cáo vi phạm, báo cáo). Cần 4 service đang chạy và đã có dữ liệu demo.
- `pnpm test:e2e:affiliate`: vòng cộng tác viên (đăng ký, duyệt, link tiếp thị, hoa hồng vào ví).
- `pnpm --filter @san/marketplace-service eval:assistant`: đánh giá chất lượng trợ lý AI.
- `load-test/`: thử tải Flash Sale bằng k6 ([`load-test/README.md`](load-test/README.md)).

CI trên GitHub Actions chạy các lệnh kiểm tra trên cho mỗi lần đẩy code.

## Tài liệu

- [`docs/ke-hoach`](docs/ke-hoach): phạm vi và danh sách chức năng có mã (ACC-01, ORD-03…).
- [`docs/phan-tich`](docs/phan-tich): quy tắc nghiệp vụ và quyết định thiết kế; bắt đầu từ `02-quyet-dinh-da-chot.md`.
- [`docs/api`](docs/api): quy ước API và danh sách sự kiện.
- [`docs/erd`](docs/erd), [`docs/so-do`](docs/so-do): lược đồ dữ liệu và sơ đồ.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): cách làm việc nhóm.
