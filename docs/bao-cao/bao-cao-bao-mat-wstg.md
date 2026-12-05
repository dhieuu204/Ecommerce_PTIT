# Báo cáo rà soát bảo mật HK Shop theo OWASP WSTG

Ngày rà soát: 04/12/2026. Nhánh: `feat/MOB-02-app-native` (commit `609fc0f`, đã gộp `main` tới `cee0c2e`).

## 1. Phạm vi và cách làm

- **Đối tượng:** web `apps/web`, 4 service `services/*` (user, marketplace, payment, approval), nền tảng chung `packages/nest-common`, cấu hình triển khai `infra/` (Docker Compose, k3s, Traefik, NetworkPolicy, giới hạn theo IP).
- **Khung đánh giá:** OWASP Web Security Testing Guide (WSTG) v4.2, đủ 12 nhóm: INFO, CONF, IDNT, ATHN, ATHZ, SESS, INPV, ERRH, CRYP, BUSL, CLNT, APIT.
- **Cách làm:** kiểm tĩnh (đọc mã nguồn và cấu hình). Không tấn công thử hệ thống đang chạy, không sửa code. Hai lỗi nghiêm trọng ở mục 3 đã được đọc lại trực tiếp trong code để xác nhận.
- **Giới hạn:** một số mục phụ thuộc cấu hình lúc chạy (header qua Cloudflare, Secret trên k3s, tường lửa GCP) cần kiểm động; liệt kê ở mục 7.

Ký hiệu trạng thái: **Đạt**, **Một phần** (có điểm cần sửa nhưng không khai thác trực tiếp được), **Lỗi** (đã xác nhận trong code), **Cần kiểm động**.

## 2. Tóm tắt

| Mức | Số lượng | Nội dung |
| --- | --- | --- |
| Nghiêm trọng | 2 | Chiếm tài khoản khi đăng ký trùng email chưa xác minh; cổng thanh toán mô phỏng cho ai cũng đánh dấu đã trả |
| Trung bình | 5 | Argo CD và Grafana mở ra Internet; thiếu HSTS; dò được email đã đăng ký; giới hạn gửi mã dùng chung toàn hệ thống; người bị khóa vẫn giữ socket và token cũ |
| Thấp | 9 | Thiếu CSP; lộ `X-Powered-By`; có thể lách luật giới hạn của Traefik; refresh token không phát hiện dùng lại; phiên không có hạn tối đa; đoán mã OTP qua nhiều lần xin mã; logo shop kiểm đường dẫn chưa chặt; số tài khoản ngân hàng lưu dạng chữ thường; webhook GHN so token không hằng thời gian |

Điểm mạnh: phân quyền theo chủ sở hữu được kiểm ngay trong câu truy vấn ở mọi tài nguyên riêng; không có SQL injection; logic tiền, tồn kho, voucher, Flash Sale chống được tranh chấp đồng thời; JWT, mật khẩu, mã OTP, chữ ký VNPay dùng thuật toán và cách so sánh đúng.

| Nhóm WSTG | Kết quả |
| --- | --- |
| INFO: thu thập thông tin | Một phần |
| CONF: cấu hình, triển khai | Một phần |
| IDNT: quản lý danh tính | **Lỗi** |
| ATHN: xác thực | Một phần |
| ATHZ: phân quyền | Đạt |
| SESS: quản lý phiên | Một phần |
| INPV: kiểm dữ liệu vào | Đạt |
| ERRH: xử lý lỗi | Đạt |
| CRYP: mã hóa | Đạt |
| BUSL: logic nghiệp vụ | **Lỗi** |
| CLNT: phía trình duyệt | Đạt |
| APIT: API | Đạt |

## 3. Lỗi nghiêm trọng

### 3.1. Chiếm tài khoản khi đăng ký trùng email chưa xác minh (WSTG-IDNT-02)

- **Vị trí:** `services/user-service/src/auth/auth.service.ts:31-58`, hàm `register()`.
- **Mô tả:** email đã đăng ký nhưng còn `UNVERIFIED` thì lần đăng ký sau **ghi đè `passwordHash` và `fullName`** mà không cần biết mật khẩu cũ. Trong 60 giây chờ, mã cũ vẫn dùng được; quá 60 giây thì mã mới cũng gửi về hộp thư của chủ email.
- **Kịch bản khai thác:**
  1. Nạn nhân đăng ký `a@x.com`, nhận mã trong hộp thư.
  2. Kẻ xấu gọi `POST /auth/register` với `a@x.com` và mật khẩu của mình.
  3. Nạn nhân nhập mã, tài khoản thành `ACTIVE` nhưng mang **mật khẩu của kẻ xấu**.
  4. Kẻ xấu đăng nhập, dùng tài khoản (địa chỉ, đơn hàng, mở shop) và khóa nạn nhân ra ngoài.
- **Cách sửa:** không đổi mật khẩu của tài khoản chưa xác minh từ yêu cầu chưa xác thực. Lưu mật khẩu chờ gắn với mã, hoặc chỉ đặt mật khẩu ở bước `verify-email`. Thêm test cho trường hợp đăng ký lại.

### 3.2. Cổng thanh toán mô phỏng cho ai cũng đánh dấu đã trả (WSTG-BUSL-01)

- **Vị trí:** `services/payment-service/src/payments/payments.controller.ts:78-97` (`@Public()`), `services/payment-service/src/payments/callbacks.service.ts:118-160` (`mockComplete`), `services/payment-service/src/config.ts` (`vnpayTmnCode`, `vnpayHashSecret`).
- **Mô tả:**
  - `GET/POST mock-gateway/payments/:ref` không cần đăng nhập và không kiểm người gọi là người mua.
  - Người gọi chọn được kết quả `SUCCESS`, `FAILED` hoặc `PAID_NO_NOTICE` cho mọi lần thanh toán đang `PENDING`.
  - Mã `ref` có dạng `<mã đơn>T<số lần>` (`payments.service.ts:165`), đoán được vì mã đơn hiện ở nhiều nơi.
  - Cổng mô phỏng tự bật khi thiếu khóa VNPay. Hai khóa này đọc bằng `text()`, không qua `assertRealInProduction`, nên bản production vẫn khởi động khi thiếu khóa. File mẫu `infra/k8s/secrets/payment-service.env.example:6-7` để trống hai khóa.
- **Kịch bản khai thác:** bản demo chưa có khóa VNPay; người mua đặt đơn trả trước rồi tự gọi API mô phỏng với `SUCCESS`, nhận hàng không mất tiền. Người khác cũng làm hỏng hoặc đánh dấu đã trả đơn không phải của mình.
- **Cách sửa:**
  1. Đọc `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` bằng `secret()` để production bắt buộc có khóa (trừ khi đặt `ALLOW_SIMULATION=true` có chủ đích).
  2. Bỏ `@Public()` ở API mô phỏng, kiểm người gọi đúng là người mua của lần thanh toán.
  3. Trước buổi demo kiểm Secret `payment-service` trên k3s đã có khóa VNPay sandbox.

## 4. Lỗi mức trung bình

| # | Nhóm | Vị trí | Mô tả | Cách sửa |
| --- | --- | --- | --- | --- |
| M1 | CONF-05 | `infra/k8s/argocd/ingress.yaml:27-31`, `infra/k8s/monitoring/ingress.yaml:76-80` | Argo CD (`/argocd`) và Grafana (`/grafana`) mở ra Internet trên tên miền chính, chỉ có mật khẩu bảo vệ, không giới hạn IP hay số lần thử. Lọt Argo CD là lọt cả cụm. | Thêm `ipAllowList` của Traefik hoặc Cloudflare Access; hoặc chỉ vào bằng `kubectl port-forward`. |
| M2 | CONF-07 | `apps/web/nginx-headers.conf`, `infra/k8s/ingress.yaml` | Không có `Strict-Transport-Security`. Lần đầu người dùng gõ `http://`, kẻ ở cùng mạng có thể hạ xuống HTTP. | Thêm `add_header Strict-Transport-Security "max-age=31536000" always;` hoặc bật HSTS trên Cloudflare. |
| M3 | IDNT-04 | `services/user-service/src/auth/auth.service.ts:80-83, 170-190`; `code.service.ts:61-85` | Dò được email đã có tài khoản: đăng nhập với email có thật trả "Còn N lần thử" và `attemptsLeft`, chạy bcrypt nên chậm hơn; email không có thì trả lỗi chung ngay. Đăng ký trả `EMAIL_TAKEN`. | Cùng một câu lỗi, bỏ `attemptsLeft` khi email không có, chạy bcrypt giả cho đều thời gian. |
| M4 | ATHN-03 | `services/user-service/src/config.ts:31`, `code.service.ts:37` | Giới hạn 200 email/giờ dùng chung toàn hệ thống: ai spam "quên mật khẩu" là chặn đăng ký và đặt lại mật khẩu của mọi người trong 1 giờ. | Giới hạn theo từng email và theo IP thay vì toàn hệ thống. |
| M5 | SESS-07 | `services/marketplace-service/src/realtime/realtime.gateway.ts:82-133`, `packages/nest-common/src/auth/jwt.ts` | Khóa người dùng hoặc gỡ quyền admin chỉ thu hồi refresh token. Access token cũ vẫn dùng được tới 15 phút ở mọi service; socket chat và thông báo chỉ kiểm lúc kết nối nên **không bị ngắt**. | Phát sự kiện khi thu hồi phiên; marketplace gọi `disconnectSockets` theo phòng của người dùng; hoặc hẹn ngắt socket lúc token hết hạn. |

## 5. Lỗi mức thấp

| # | Nhóm | Vị trí | Mô tả | Cách sửa |
| --- | --- | --- | --- | --- |
| L1 | CONF-12 | `apps/web/nginx-headers.conf` | Không có `Content-Security-Policy`. Hiện chưa có XSS, nhưng không có lớp chặn nếu sau này xuất hiện. | Bắt đầu bằng `Content-Security-Policy-Report-Only` với `default-src 'self'; img-src 'self' data: https:; connect-src 'self' wss:; frame-ancestors 'self'; object-src 'none'`. |
| L2 | INFO-02 | `packages/nest-common/src/setup-app.ts:23-41`, `apps/web/nginx.conf:21-35` | API trả header `X-Powered-By: Express`, lộ framework. | `app.disable('x-powered-by')` trong `setupApp`, hoặc `proxy_hide_header X-Powered-By;` ở nginx. |
| L3 | ATHN-03 | `infra/k8s/security/rate-limit.yaml:47,51-55` | Luật giới hạn dùng `Path()` khớp chính xác, phân biệt hoa thường; Express bỏ qua `/` cuối và hoa thường nên `/api/user/v1/auth/login/` có thể lách luật (cần kiểm động). Khóa 5 lần sai ở tầng ứng dụng vẫn còn. | Dùng ``PathRegexp(`(?i)^/api/user/v1/auth/(login\|register\|...)/?$`)``, hoặc bật `caseSensitive`/`strict` cho router. |
| L4 | ATHN-03 | `services/user-service/src/auth/code.service.ts:46-88` | Mỗi lần xin mã mới (60 giây một lần) lại có thêm 5 lượt đoán: khoảng 7.200 lần/ngày cho một tài khoản trên 10⁶ mã (khoảng 0,7%/ngày). Đổi mật khẩu không đếm lần nhập sai mật khẩu cũ (`me.service.ts:119-126`). | Giới hạn số mã mỗi ngày cho một tài khoản; đếm lần sai ở đổi mật khẩu. |
| L5 | SESS | `services/user-service/src/sessions/session.service.ts:83-110` | Dùng lại refresh token cũ chỉ trả 401, không hủy cả phiên; token bị lộ vẫn dùng được nếu kẻ xấu đổi mới trước. Phiên 7 ngày tự gia hạn mỗi lần làm mới, không có hạn tối đa. | Giữ băm của token trước, gặp lại thì thu hồi cả phiên; thêm hạn tuyệt đối cho phiên. |
| L6 | INPV / BUSL-09 | `services/marketplace-service/src/shops/shops.service.ts:432-446` | Logo và ảnh bìa shop chỉ kiểm tiền tố đường dẫn, nên chèn được `../` để trỏ sang ảnh public của người khác. Không đổi được máy chủ, không thành XSS. | Dùng `assertUploadedImage(storage, url, shopLogoPrefix(userId))` như ảnh sản phẩm. |
| L7 | CRYP-03 | `services/payment-service/prisma/schema.prisma:250,471`, `services/marketplace-service/prisma/schema.prisma:99,933,1211` | Số tài khoản ngân hàng lưu dạng chữ thường trong database (API đã che bớt khi trả ra). | Chấp nhận được cho đồ án; nêu rõ với hội đồng, hoặc mã hóa cột. |
| L8 | CRYP | `services/marketplace-service/src/shipping/shipping.controller.ts:52` | Webhook GHN so token bằng `!==`, không hằng thời gian. | Dùng `crypto.timingSafeEqual` như chữ ký VNPay. |
| L9 | ATHZ-02 | `services/user-service/src/admin-users/admin-users.service.ts:120-145` | Admin SYSTEM tự cấp được quyền FINANCE cho mình hoặc tài khoản phụ, làm yếu luật "2 admin FINANCE khác nhau" khi điều chỉnh ví. Có ghi nhật ký. | Cấm tự cấp quyền, hoặc cần admin SYSTEM thứ hai duyệt khi cấp FINANCE. |

Ghi chú thêm (không tính là lỗi):

- `POST /payments` trả lại kết quả cũ theo `Idempotency-Key` trước khi kiểm người mua (`payments.service.ts:100-119`). Khai thác cần biết cả khóa UUID lẫn mã đơn của nạn nhân; nên đưa bước kiểm người mua lên trước.
- VNPay IPN nhận `vnp_SecureHash` lặp thành mảng thì lỗi 500 (`gateway/vnpay-sign.ts:42`); chữ ký vẫn giữ, không lách được.
- Docker Compose khi dev mở PostgreSQL, RabbitMQ (cả trang quản lý 15672), MinIO console, Mailpit ra `0.0.0.0` với mật khẩu mặc định (`infra/docker-compose.yml`). Không ảnh hưởng k3s; nên gắn vào `127.0.0.1`.
- Liên kết lấy từ dữ liệu ở `apps/web/src/pages/admin/affiliates.tsx:252`, chân trang và banner chưa đi qua `safeHref`. React 19 đã chặn `javascript:` nên hiện không khai thác được.
- Tài khoản demo dùng chung (có `admin@example.com` đủ 4 quyền) nằm trên Internet sau một mật khẩu chung `DEMO_PASSWORD`.

## 6. Chi tiết theo từng nhóm WSTG

### INFO: thu thập thông tin (Một phần)

- Đạt: tài liệu API Swagger tắt khi `NODE_ENV=production` (`packages/nest-common/src/runtime.ts:18-22`, `services/Dockerfile:47`, `infra/k8s/apps/config.yaml:10`).
- Đạt: `/health` nằm ngoài tiền tố API, nginx chỉ chuyển `/api/*`; trang sức khỏe hệ thống cần quyền `SYSTEM`.
- Đạt: Vite không xuất source map; `robots.txt` chặn toàn bộ, có `X-Robots-Tag`; nginx `server_tokens off`.
- Lỗi thấp: `X-Powered-By` (L2).

### CONF: cấu hình và triển khai (Một phần)

- Đạt: không bật CORS ở service nào, mọi thứ cùng nguồn qua nginx; Socket.IO xác thực bằng token trong `handshake.auth`, không dựa cookie.
- Đạt: có `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
- Đạt: bucket public của MinIO chỉ cho `s3:GetObject`, không liệt kê được; bucket riêng tư chỉ đọc qua API có kiểm quyền; tên file do server sinh bằng UUID.
- Đạt: không commit bí mật; Secret k3s sinh bằng `openssl rand` và RSA-2048; NetworkPolicy chặn mặc định.
- Đạt: RabbitMQ không có trang quản lý trên k3s; Prometheus chỉ mở `/prom/api/v1/write` có Basic Auth.
- Lỗi: M1 (Argo CD, Grafana), M2 (HSTS), L1 (CSP), L3 (luật Traefik).

### IDNT: quản lý danh tính (Lỗi)

- Lỗi nghiêm trọng: mục 3.1.
- Lỗi trung bình: M3 (dò email).
- Đạt: 4 bộ quyền `MODERATION`, `SUPPORT`, `FINANCE`, `SYSTEM`; chỉ `SYSTEM` cấp quyền; admin không tự gỡ `SYSTEM` hay tự khóa mình; mọi thay đổi ghi nhật ký.
- Đạt: bắt buộc xác minh email trước khi đăng nhập; email chuẩn hóa chữ thường.
- Ghi chú: L9 (tự cấp quyền FINANCE).

### ATHN: xác thực (Một phần)

- Đạt: khóa tài khoản 15 phút sau 5 lần sai, đếm nguyên tử trong database.
- Đạt: mã OTP 6 số tạo bằng `crypto.randomInt`, lưu băm SHA-256, tối đa 5 lần nhập, có hạn.
- Đạt: đặt lại mật khẩu dùng mã một lần, hạn 10 phút, thu hồi mọi phiên; đổi mật khẩu cần mật khẩu cũ và thu hồi phiên khác; đổi email cần mã ở cả email cũ và mới.
- Đạt: mọi route mặc định cần đăng nhập (`APP_GUARD` toàn cục, `@Public` để mở); route công khai có ghi dữ liệu chỉ là `auth/*`, webhook GHN (có token), VNPay IPN (có chữ ký) và cổng mô phỏng (mục 3.2).
- Đạt: Google OAuth có `state` trong cookie HttpOnly, bắt buộc `email_verified`, kiểm `iss`/`aud`, tìm tài khoản theo `sub` trước. Không có PKCE và nonce, chấp nhận được với client bí mật. Gộp tự động vào tài khoản mật khẩu cùng email mà không báo người dùng.
- Đạt: job nạp dữ liệu demo trên k3s chạy tay, đọc mật khẩu từ Secret và từ chối mật khẩu công khai `demo12345` ở production.
- Một phần: mật khẩu chỉ cần 8 tới 72 ký tự, không kiểm mật khẩu đã lộ; bcrypt cắt ở 72 byte nên mật khẩu tiếng Việt dài có thể bị cắt ngầm.
- Lỗi: M4 (giới hạn email toàn hệ thống), L3, L4.

### ATHZ: phân quyền (Đạt)

- Mọi tài nguyên riêng đều lọc theo chủ sở hữu ngay trong câu truy vấn: đơn hàng phía người mua (`orders.service.ts:369,380,407,453,487`) và phía shop (`findSellerOrder` `:793-797`), trả hàng (`returns.service.ts:234-236,325,665-670`), địa chỉ (`address.service.ts:115`), giỏ (`cart.service.ts:285,338,345`), chat (`chat.service.ts:293-305`), thông báo, đánh giá, voucher (`vouchers.service.ts:289`), sản phẩm, rút tiền (`withdrawals.service.ts:229`), trạng thái thanh toán (`payments.service.ts:191`).
- Ảnh riêng tư (bằng chứng trả hàng, báo cáo vi phạm, ảnh chat): đường dẫn kiểm bằng mẫu UUID/tên file và quyền người xem; không đi ngược thư mục được.
- Mọi controller `admin…` có `@RequirePermissions`. Admin không xử lý việc của chính mình: duyệt shop, kiểm duyệt, báo cáo, tranh chấp, kiểm tra đơn, rút tiền, CTV.

### SESS: quản lý phiên (Một phần)

- Đạt: JWT ký RS256, khóa 2048 bit, khi kiểm chỉ chấp nhận `RS256`, kiểm `iss`/`aud`/`exp`, bắt buộc `kid`, hạn 15 phút (`packages/nest-common/src/auth/jwt.ts:95-140`).
- Đạt: refresh token sinh bằng `randomBytes(32)`, lưu băm, đổi mới nguyên tử; làm mới từ chối người dùng không còn `ACTIVE`.
- Đạt: cookie `san_refresh` có `HttpOnly`, `SameSite=Lax`, `Secure` ở production, đường dẫn `/api/user/v1/auth`; access token chỉ nằm trong bộ nhớ trình duyệt.
- Đạt: không có cố định phiên (session fixation); `refresh`/`logout` chỉ nhận POST nên `SameSite=Lax` chặn CSRF; đăng xuất thu hồi phiên phía server.
- Lỗi: M5 (token cũ và socket sau khi khóa), L5 (dùng lại refresh token, phiên không có hạn tối đa).

### INPV: kiểm dữ liệu vào (Đạt)

- SQL injection: code ứng dụng không dùng `$queryRawUnsafe`/`$executeRawUnsafe`/`Prisma.raw`; mọi SQL dạng tagged nên giá trị được truyền tham số. ORDER BY lấy từ bảng cố định (`catalog.service.ts:343-349,554-558`). Mẫu LIKE thoát `%`, `_`, `\` (`common/like.ts:2-3`). Chuỗi tìm kiếm full-text chỉ giữ `[a-z0-9]` (`catalog/search/parse-query.ts:46`).
- XSS phía server: chỉ một mẫu email có HTML, mọi giá trị qua `escapeHtml` (`notification-mail.events.ts:10,57-64`).
- Không có `eval`, `new Function`, template engine hay `child_process` trong code ứng dụng.
- Host header: không đọc `Host`/`X-Forwarded-Host`; email gửi mã 6 số, link dựng từ `config.webUrl`.
- SSRF: mọi lệnh gọi ra ngoài dùng địa chỉ cấu hình sẵn; không có tính năng nhập ảnh từ URL.
- Tải file: nhận diện loại bằng byte đầu (`uploads/image-type.ts`), chỉ JPG/PNG/WebP, giới hạn dung lượng, tên đối tượng do server sinh (`prefix/<userId>/<UUID>.<đuôi>`).
- Excel xuất ra dùng `inlineStr` nên ô bắt đầu bằng `= + - @` vẫn là chữ; tên file tải về cố định.
- `ValidationPipe` toàn cục bật `whitelist: true`, `transform: true`.
- Trợ lý AI: công cụ chỉ đọc, mã người dùng lấy từ phía server chứ không từ tham số mô hình; web chỉ dựng link nội bộ từ mã sản phẩm/đơn.
- RabbitMQ chỉ 4 service vào được (NetworkPolicy). Nên tách tài khoản RabbitMQ cho từng service.
- Lỗi thấp: L6.

### ERRH: xử lý lỗi (Đạt)

- `AllExceptionsFilter` (`packages/nest-common/src/errors/all-exceptions.filter.ts:42-58`) trả `INTERNAL_ERROR` chung cho lỗi không phải `HttpException`; stack trace chỉ ghi log kèm mã truy vết, không trả về người dùng.

### CRYP: mã hóa (Đạt)

- HTTPS qua Cloudflare Full (strict) và chứng chỉ Let's Encrypt; HTTP tự chuyển sang HTTPS. Bên trong cụm (PostgreSQL, MinIO) chưa mã hóa, có NetworkPolicy che chắn.
- Mật khẩu băm bcrypt, cost 10 (`services/user-service/src/common/password.ts:3`).
- Chữ ký VNPay HMAC-SHA512, so bằng `timingSafeEqual` (`services/payment-service/src/gateway/vnpay-sign.ts:22-44`).
- Lỗi thấp: L7, L8.

### BUSL: logic nghiệp vụ (Lỗi)

- Lỗi nghiêm trọng: mục 3.2.
- Đạt: checkout không nhận giá từ client, tính lại trong giao dịch và báo `CHECKOUT_CHANGED` nếu khác (`checkout.service.ts:333-356`); số lượng là số nguyên từ 1 tới giới hạn.
- Đạt: tồn kho, Flash Sale, lượt voucher trừ bằng SQL có điều kiện (`checkout.service.ts:633-676`); khóa theo người mua để giữ giới hạn mỗi người; voucher chỉ áp cho shop của nó; giảm giá không vượt giá trị đơn.
- Đạt: hoàn tiền tính từ dòng hàng, không vượt số đã trả; rút tiền khóa dòng ví, không cho số dư âm, mỗi ví một yêu cầu mở.
- Đạt: VNPay IPN kiểm chữ ký, số tiền và trạng thái cuối; trang trả về kiểm đúng người mua và tra cứu lại cổng.
- Đạt: CTV không hưởng hoa hồng đơn của chính mình, không quảng bá shop của mình.
- Đạt: mọi chuyển trạng thái đơn kiểm trạng thái hiện tại trong giao dịch có khóa; đánh giá cần đơn đã hoàn tất của chính người mua.

### CLNT: phía trình duyệt (Đạt)

- Không có `dangerouslySetInnerHTML`, `innerHTML`, `eval`. Phần hiển thị văn bản định dạng (`lib/rich-text.ts`) dựng phần tử React, link qua `safeHref`.
- `returnTo` sau đăng nhập được kiểm ở cả web và server, không chuyển ra trang ngoài.
- `localStorage` chỉ giữ lịch sử tìm kiếm, mã click CTV, cấu hình hiển thị; bản build chỉ có `VITE_APP_VERSION`.
- Trang kết quả VNPay chỉ báo thành công khi server xác nhận `PAID`.
- Chống nhúng trang bằng `X-Frame-Options: SAMEORIGIN`; không xử lý `postMessage`, không iframe.

### APIT: API (Đạt)

- Chống gán hàng loạt (mass assignment): `whitelist: true` bỏ trường lạ; `UpdateProfileDto` không có quyền, vai trò, trạng thái.
- API công khai không trả email, số điện thoại, tài khoản ngân hàng; đánh giá che tên người mua.
- Có giới hạn số dòng mỗi trang (`MAX_PAGE_SIZE`).
- Không có API nội bộ lộ ra ngoài: các service gọi nhau qua REST công khai kèm JWT của chính người dùng.

## 7. Cần kiểm động trên hệ thống thật

| Việc | Cách kiểm |
| --- | --- |
| Header thật qua Cloudflare (HSTS, CSP, `X-Powered-By`) | `curl -sI https://<tên miền>/` và `curl -sI https://<tên miền>/api/market/v1/categories` |
| Lách luật giới hạn Traefik | Gửi nhiều lần `POST /api/user/v1/auth/login/` (có `/` cuối) và `/api/user/v1/Auth/Login`, xem có nhận 429 không |
| Tường lửa GCP chỉ cho Cloudflare vào | Gọi thẳng IP máy chủ cổng 80/443 từ ngoài; luật giới hạn theo `CF-Connecting-IP` chỉ đúng khi đã chạy `infra/k8s/security/gcp-firewall.sh cloudflare` |
| Khóa VNPay trên k3s | `kubectl get secret payment-service -o jsonpath='{.data.VNPAY_TMN_CODE}'` khác rỗng; gọi `POST /api/payment/v1/mock-gateway/payments/<ref>` phải bị từ chối |
| Argo CD và Grafana | Mở `/argocd`, `/grafana` từ mạng ngoài; thử đăng nhập sai nhiều lần |
| Lỗi 3.1 | Đăng ký email A, đăng ký lại A bằng mật khẩu khác, nhập mã của lần đầu, thử đăng nhập bằng mật khẩu thứ hai |

## 8. Thứ tự sửa đề xuất

1. Sửa 3.1 (đăng ký ghi đè mật khẩu), kèm test.
2. Sửa 3.2 (bắt buộc khóa VNPay ở production, bắt đăng nhập ở cổng mô phỏng); kiểm Secret k3s trước buổi demo.
3. Che Argo CD và Grafana (M1).
4. Thêm HSTS và CSP, tắt `X-Powered-By`, sửa luật Traefik (M2, L1, L2, L3).
5. Thống nhất câu trả lời đăng nhập và xác minh; giới hạn gửi mã theo từng email (M3, M4, L4).
6. Ngắt socket và chặn token khi khóa người dùng; phát hiện refresh token dùng lại (M5, L5).
7. Các mục thấp còn lại (L6 tới L9).

## Phụ lục: app điện thoại (`apps/native`) theo OWASP MASVS v2

Kiểm tĩnh trên mã nguồn cùng ngày, chưa kiểm APK.

| Nhóm | Kết quả | Ghi chú |
| --- | --- | --- |
| STORAGE | Đạt | Access token trong bộ nhớ; refresh token và mã thiết bị trong `expo-secure-store` (Keystore/Keychain); không AsyncStorage, không ghi log. |
| CRYPTO | Đạt | `Crypto.randomUUID()` cho mã thiết bị và khóa chống làm lặp; không có khóa bí mật trong code. |
| AUTH | Đạt | Server tự kiểm JWT và quyền; có `RequireAuth`/`RequirePermission`; đăng xuất thu hồi phía server. |
| NETWORK | Cần sửa | `app.json` bật `usesCleartextTraffic` và `NSAllowsArbitraryLoads` cho mọi bản build, máy chủ mặc định `http://`; không gắn chứng chỉ. Chỉ nên bật HTTP ở bản dev. |
| PLATFORM | Lưu ý | Deep link `hkshop://` không tự thao tác khi chưa bấm; tham số VNPay có chữ ký. WebView chỉ dùng ở màn `vnpay-gateway` để mở trang VNPay: không nạp mã JS của app, không nhận tin nhắn từ trang, chỉ chạy `http/https` (đường dẫn khác giao cho hệ điều hành); trang trả về bị chặn lại và payment-service vẫn kiểm chữ ký, tra cứu VNPay trước khi ghi đã trả. App khác có thể đăng ký trùng `hkshop://`. |
| CODE | Lưu ý | `buildUrl` (`src/lib/api.ts`) dùng nguyên đường dẫn bắt đầu bằng `http` mà vẫn gắn token; nên chỉ cho phép `SERVER_URL`. |
| RESILIENCE | Chưa có | Không phát hiện root/jailbreak, không làm rối code; cần duyệt thêm thư viện nếu muốn làm. |
| PRIVACY | Đạt | Mã thiết bị là UUID ngẫu nhiên; không có thư viện theo dõi; chỉ xin quyền thư viện ảnh. |
