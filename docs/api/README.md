# Hợp đồng API và sự kiện

Nhóm chọn cách **code trước, sinh tài liệu**: không viết file OpenAPI bằng tay. Thư mục này chỉ giữ:

| Nội dung | Ở đâu |
| --- | --- |
| Quy ước chung (đường dẫn, đăng nhập, lỗi, phân trang) | File này, mục 1 |
| Danh sách API từng phase và quy tắc chính của mỗi API | File này, mục 2 (P1), mục 3 (P2), mục 4 (P3), mục 5 (P4), mục 6 (P5), mục 7 (P6) |
| Sự kiện giữa các service qua RabbitMQ | `events.md` + kiểu TypeScript trong `packages/shared/src/events` |
| Chi tiết từng API (trường, kiểu, mã lỗi) | Tự sinh từ code, xem mục 8 |

Muốn thêm hoặc đổi API so với danh sách ở mục 2–7, hoặc đổi sự kiện: sửa file này / `events.md` trong cùng Pull Request và báo người phụ trách các service bị ảnh hưởng.

## 1. Quy ước chung

### Đường dẫn

Mỗi service một tiền tố, Ingress NGINX chuyển theo tiền tố:

| Tiền tố | Service | Cổng khi chạy local |
| --- | --- | --- |
| `/api/user/v1` | user-service | 3001 |
| `/api/market/v1` | marketplace-service | 3002 |
| `/api/payment/v1` | payment-service | 3003 |
| `/api/approval/v1` | approval-service | 3004 |

- Tiền tố được đặt sẵn trong `src/main.ts` của mỗi service (`setGlobalPrefix`); controller chỉ khai phần sau, ví dụ `@Controller('auth')`. Riêng `GET /health` nằm ngoài tiền tố để Kubernetes kiểm tra.
- Tài nguyên của chính người đang đăng nhập dùng `me` (ví dụ `/api/user/v1/me/addresses`, `/api/market/v1/shops/me`).
- API cho admin nằm dưới `/admin/...` của từng service.
- Web chạy local: Vite proxy chuyển `/api/user` → `localhost:3001`, `/api/market` → `3002`, `/api/payment` → `3003`, `/api/approval` → `3004`.

### Đăng nhập và quyền

- Đăng nhập xong, web nhận **access token** (JWT, sống 15 phút) trong body và **refresh token** (7 ngày) trong cookie `httpOnly` chỉ gửi tới `/api/user/v1/auth`.
- Mọi API cần đăng nhập gửi header `Authorization: Bearer <access token>`. Hết hạn (401 `TOKEN_EXPIRED`) thì web gọi `POST /api/user/v1/auth/refresh` lấy vé mới rồi gọi lại.
- JWT ký bằng **RS256**. Khóa công khai ở `GET /api/user/v1/.well-known/jwks.json`; các service tải ở lần kiểm vé đầu tiên, lưu lại, gặp mã khóa (`kid`) lạ thì tải lại. Code kiểm vé có sẵn trong `packages/nest-common`.
- Nội dung JWT: kiểu `JwtClaims` trong `packages/shared/src/auth.ts`.

```json
{
  "iss": "user-service",
  "aud": "san",
  "sub": "0192f1c4-…",
  "email": "an@gmail.com",
  "name": "Nguyễn Văn An",
  "perms": ["MODERATION"],
  "iat": 1760000000,
  "exp": 1760000900
}
```

- `sub` là userId. `perms` là bộ quyền admin, rỗng nếu không phải admin: `MODERATION` (kiểm duyệt), `SUPPORT` (hỗ trợ), `FINANCE` (tài chính/rủi ro), `SYSTEM` (quản trị hệ thống).
- Thu hồi quyền có hiệu lực khi vé hiện tại hết hạn (tối đa 15 phút), vì user-service thu hồi luôn refresh token của người đó.
- "Seller" không phải một quyền trong JWT: marketplace-service tự biết ai là chủ shop nào và shop đang ở trạng thái nào.

### Dữ liệu

- Mã định danh: UUID (chuỗi). Mã GHN giữ đúng kiểu của GHN (`provinceId`, `districtId` là số; `wardCode` là chuỗi).
- Thời gian: chuỗi ISO 8601 giờ UTC, ví dụ `2026-10-08T15:47:13Z`. Web tự đổi sang giờ Việt Nam khi hiển thị.
- Tiền: số nguyên đồng (VND).
- Tên trường JSON: `camelCase`.

### Lỗi

Mọi lỗi trả cùng một dạng (kiểu `ErrorBody` trong `packages/shared/src/http.ts`), `message` bằng tiếng Việt để web hiển thị thẳng:

```json
{
  "code": "LOGIN_LOCKED",
  "message": "Bạn đã nhập sai 5 lần. Thử lại sau 15 phút.",
  "details": { "retryAfterSeconds": 840 }
}
```

| HTTP | Khi nào |
| --- | --- |
| 400 `VALIDATION_ERROR` | Dữ liệu gửi lên sai; `details.fields` liệt kê từng trường sai. Gồm cả JSON hỏng và số vượt giới hạn: mọi trường số có giới hạn trên, tối đa 2.147.483.647 (`MAX_DB_INT`, vừa cột số nguyên của database), `page` tối đa 1.000.000 (BM-06) |
| 401 `UNAUTHENTICATED` / `TOKEN_EXPIRED` | Chưa đăng nhập / vé hết hạn |
| 403 `FORBIDDEN` | Đăng nhập rồi nhưng không có quyền |
| 404 `NOT_FOUND` | Không có hoặc không được phép biết là có |
| 409 | Xung đột trạng thái (mã cụ thể theo từng API, ghi ở mục 2) |
| 413 `PAYLOAD_TOO_LARGE` | Body quá lớn: JSON tối đa 100 KB (mặc định của Express); ảnh có giới hạn riêng ở API tải ảnh |
| 423, 429 | Bị khóa tạm / thử quá nhiều lần (`details.retryAfterSeconds`) |
| 500 `INTERNAL_ERROR` | Lỗi trong code; chi tiết chỉ ghi vào log kèm `X-Correlation-Id`, không trả ra ngoài |

### Bộ nhớ đệm

Mọi phản hồi API mặc định kèm `Cache-Control: no-store` (BM-07): hồ sơ, đơn hàng, ví không nằm lại trong bộ nhớ đệm của trình duyệt hay proxy. API công khai muốn cho lưu thì tự khai báo (`GET /categories`: `public, max-age=60`; địa giới hành chính: `public, max-age=3600`).

### Danh sách dài

Query `page` (từ 1, tối đa 1.000.000) và `pageSize` (mặc định 20, tối đa 100). Trả về (kiểu `Page<T>`):

```json
{ "items": [], "page": 1, "pageSize": 20, "total": 57 }
```

### Con số cấu hình

Các con số trong quy tắc P1 (hạn mã 10 phút, sai tối đa 5 lần, khóa đăng nhập 15 phút, gửi lại mã sau 60 giây, tối đa 10 địa chỉ, logo tối đa 2 MB…) đọc từ file `.env` của service, có giá trị mặc định trong code và được liệt kê trong `.env.example`. Từ P3 các con số về đơn và tiền chuyển vào bảng `settings` để admin sửa trên web (quyết định 09/10, `docs/phan-tich/08-quyet-dinh-chot-p1.md`).

### Chống gửi lặp

API tạo hồ sơ (nộp hồ sơ shop, yêu cầu đổi thông tin) nhận header `Idempotency-Key` (UUID do web sinh mỗi lần bấm nút). Key được lưu vào cột `request_key` của hồ sơ; gửi lại cùng key thì trả lại hồ sơ đã tạo, không tạo bản mới. Thiếu key → 400 `IDEMPOTENCY_KEY_REQUIRED`; key đã dùng cho người khác → 409 `IDEMPOTENCY_KEY_REUSED`.

### Nhật ký thao tác admin

Mỗi service tự lưu nhật ký thao tác admin của mình (bảng `audit_log`, cùng các cột ở cả 4 service) và có `GET /admin/audit-logs` (bộ quyền `SYSTEM`, lọc `from`, `to`, `actorId`, `action`). Mỗi dòng kèm `targetName`: tên dễ đọc của đối tượng (tên shop, mã đơn, tên sản phẩm, họ tên người dùng…) do service tra trong database của mình lúc đọc, nên cả dòng ghi từ trước cũng có tên; không tra được (đối tượng đã xóa) thì `null` (QT-25). Trang admin của web gọi cả các service rồi gộp theo thời gian. Tương tự, mỗi service có sẵn `GET /admin/system/health` (mục 20).

## 2. Danh sách API P1

Mã chức năng (ACC, SHP, ADM) theo kế hoạch trong `docs/ke-hoach`.

### user-service (`/api/user/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/auth/register` | Guest | ACC-01 | Nhập họ tên, email, mật khẩu (**từ 8 ký tự, không bắt buộc chữ hoa/số/ký tự đặc biệt**; tối đa 72). Tạo tài khoản `UNVERIFIED`, gửi mã 6 số qua email (hạn 10 phút, sai tối đa 5 lần). Email đã xác minh → 409 `EMAIL_TAKEN`. Email chưa xác minh → cập nhật và gửi mã mới. Không gửi được mail → 503 `MAIL_SEND_FAILED` (tài khoản vẫn tạo, bấm gửi lại mã). |
| POST `/auth/verify-email` | Guest | ACC-01 | Đúng mã → `ACTIVE` và đăng nhập luôn. Sai → 400 `CODE_INVALID` kèm `attemptsLeft`. Hết hạn hoặc sai 5 lần → 400 `CODE_EXPIRED`. |
| POST `/auth/resend-verification` | Guest | ACC-01 | Luôn trả 202 (không lộ email có tồn tại không). Cách nhau ít nhất 60 giây. |
| POST `/auth/login` | Guest | ACC-02 | Sai → 401 `INVALID_CREDENTIALS` kèm `attemptsLeft`. Sai 5 lần liên tiếp → khóa 15 phút (423 `LOGIN_LOCKED`). Chưa xác minh → 403 `EMAIL_NOT_VERIFIED`. Bị admin khóa → 403 `ACCOUNT_LOCKED`. `portal`: `shop` (mặc định) hoặc `admin` (tài liệu 28); đúng mật khẩu nhưng sai cổng → 403 `NOT_STAFF` (tài khoản khách gửi `portal: admin`). Tài khoản quản trị đăng nhập chung trang với khách (tài liệu 28, đổi 13/12/2026). Google từ chối tài khoản quản trị (`?error=staff_account`). |
| GET `/auth/google/start` → `/auth/google/callback` | Guest | ACC-01, ACC-02 | Email Google đã có tài khoản → tự gộp, đăng nhập được cả hai cách. Chưa có → tạo tài khoản `ACTIVE`, họ tên lấy từ Google. Gộp vào tài khoản chưa xác minh thì xóa mật khẩu cũ (người đặt chưa chứng minh là chủ email). Đặt cookie refresh rồi chuyển về web (`returnTo`); lỗi thì về `/dang-nhap?error=...`. Chưa cấu hình Google → 503 `GOOGLE_NOT_CONFIGURED`. |
| POST `/auth/refresh` | Web (cookie) | ACC-02 | Trả access token mới và đổi luôn refresh token (dùng một lần). Mỗi phiên là 1 dòng bảng `sessions`; refresh token cũ dùng lại → 401. |
| POST `/auth/logout` | Đã đăng nhập | ACC-02 | Thu hồi refresh token hiện tại, xóa cookie. |
| POST `/auth/forgot-password` | Guest | ACC-03 | Luôn trả 202. Gửi mã 6 số, quy tắc như mã xác minh. |
| POST `/auth/reset-password` | Guest | ACC-03 | Email + mã + mật khẩu mới. Thành công → thu hồi mọi phiên (đăng xuất mọi nơi). |
| GET, PATCH `/me` | Đã đăng nhập | ACC-04 | Sửa họ tên, SĐT (`0` + 9 số), ngày sinh, giới tính. Không sửa email ở P1. |
| POST `/me/password` | Đã đăng nhập | ACC-03 | Cần mật khẩu hiện tại (sai → 400 `WRONG_PASSWORD`); tài khoản chỉ có Google thì bỏ trống để đặt lần đầu. Thu hồi các phiên khác (vé mang mã phiên `sid`). |
| GET, POST `/me/addresses` | Đã đăng nhập | ACC-04 | Tối đa 10 địa chỉ (409 `ADDRESS_LIMIT`). Mã tỉnh/huyện/xã kiểm qua marketplace-service (không gọi được → 503 `LOCATION_SERVICE_UNAVAILABLE`). Địa chỉ đầu tiên tự thành mặc định. |
| PATCH, DELETE `/me/addresses/{addressId}` | Đã đăng nhập | ACC-04 | Xóa địa chỉ mặc định → địa chỉ mới nhất còn lại thành mặc định. |
| POST `/me/addresses/{addressId}/default` | Đã đăng nhập | ACC-04 | |
| GET `/admin/users`, `/admin/users/{userId}` | `SYSTEM` | ACC-05 | Lọc theo email/tên, trạng thái, bộ quyền, `kind=STAFF\|CUSTOMER` (nhân viên hoặc khách, tài liệu 28). |
| POST `/admin/users/staff` | `SYSTEM` | ACC-05 | Tạo tài khoản nhân viên quản trị (tài liệu 28): email chưa có tài khoản (409 `EMAIL_TAKEN`), họ tên, bộ quyền (ít nhất một), lý do. Tài khoản ACTIVE chưa có mật khẩu; gửi thư mời đặt mật khẩu ở `/quan-tri/quen-mat-khau`, trả `inviteSent`. Ghi nhật ký `CREATE_STAFF`. |
| PUT `/admin/users/{userId}/permissions` | `SYSTEM` | ACC-05 | Chỉ cho nhân viên (tài khoản khách → 409 `NOT_STAFF`, tài liệu 28). Gửi danh sách đầy đủ (ít nhất một) + lý do. Không tự bỏ `SYSTEM` của mình (409 `CANNOT_REMOVE_OWN_SYSTEM`). Bỏ quyền → thu hồi refresh token người đó. Ghi nhật ký. |
| POST `/admin/users/{userId}/lock`, `/unlock` | `SYSTEM` | ACC-05 | Bắt buộc lý do. Khóa → thu hồi mọi phiên. Không tự khóa mình (409 `CANNOT_LOCK_SELF`); khóa lại tài khoản đang khóa → 409 `ALREADY_LOCKED`, mở khóa tài khoản không bị khóa → 409 `NOT_LOCKED`. Ghi nhật ký. |
| GET `/admin/audit-logs` | `SYSTEM` | ADM-02 | Xem mục 1. |
| GET `/.well-known/jwks.json` | Các service | ACC-02 | Khóa công khai, không cần đăng nhập. |

### marketplace-service (`/api/market/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/locations/provinces` | Mọi người, user-service | SHP-03, ACC-04 | Danh sách tỉnh/huyện/xã lấy từ GHN, lưu trong market_db, việc định kỳ (pg-boss) cập nhật mỗi ngày. Không cần đăng nhập. Trả mảng `[{ id, name }]` (huyện cũng vậy, xã là `[{ code, name }]`); user-service dùng dạng này để kiểm địa chỉ. |
| GET `/locations/provinces/{provinceId}/districts` | Mọi người | SHP-03, ACC-04 | |
| GET `/locations/districts/{districtId}/wards` | Mọi người | SHP-03, ACC-04 | |
| POST `/uploads/shop-logo` | Đã đăng nhập | SHP-01 | Gửi file dạng multipart. Chỉ JPG/PNG/WebP (nhận diện theo nội dung file), tối đa 2 MB: sai → 400 `INVALID_IMAGE` / `FILE_TOO_LARGE` / `FILE_REQUIRED`; MinIO lỗi → 503 `STORAGE_UNAVAILABLE`. Lưu vào MinIO trong thư mục riêng của người tải (`shop-logos/<userId>/...`), trả `{ url }`. Khi nộp hồ sơ, marketplace kiểm `logoUrl` nằm trong thư mục của chính người đó. |
| POST `/uploads/shop-cover` | Chủ shop đã duyệt | SHP-07 | Ảnh bìa gian hàng, multipart như `shop-logo`, tối đa 3 MB (`SHOP_COVER_MAX_MB`). Chưa có shop được duyệt → 409 `SHOP_NOT_ACTIVE`. Lưu vào `shop-covers/<userId>/...`, trả `{ url }` để gửi kèm PATCH `/shops/me`. |
| GET `/shops/me` | Đã đăng nhập | SHP-01, SHP-03 | Trạng thái shop: `NONE` (chưa nộp), `PENDING`, `REJECTED` (kèm lý do), `ACTIVE`, `SUSPENDED` (từ P2, kèm `shop.suspendReason`); phiên bản hiện tại; yêu cầu đổi thông tin đang chờ (nếu có). |
| POST `/shops/me/applications` | Đã đăng nhập | SHP-01 | Có `Idempotency-Key`. Hồ sơ đủ: tên, mô tả, logo, SĐT, địa chỉ lấy hàng (mã GHN), tài khoản ngân hàng. Tạo phiên bản mới `PENDING` (thay bản đang chờ nếu có), phát `shop_application.submitted`. Shop đã `ACTIVE` → 409 `SHOP_ALREADY_ACTIVE`. Tên trùng shop khác (không phân biệt hoa thường) → 409 `SHOP_NAME_TAKEN`. |
| PATCH `/shops/me` | Chủ shop `ACTIVE` | SHP-03, SHP-07 | Mô tả, logo, ảnh bìa (`coverUrl`: ảnh trong `shop-covers/<userId>/` của chính người đó, sai → 400 ô `coverUrl`; `null` để gỡ), SĐT, địa chỉ lấy hàng: áp dụng ngay. Ghi nhật ký. Shop chưa hoạt động → 409 `SHOP_NOT_ACTIVE`. |
| POST `/shops/me/change-requests` | Chủ shop `ACTIVE` | SHP-03 | Có `Idempotency-Key`. Đổi tên shop và/hoặc tài khoản ngân hàng phải duyệt lại; shop vẫn bán bằng thông tin cũ. Phát `shop_application.submitted` loại `CHANGE`. Đang có yêu cầu chờ → bản mới thay bản cũ. Không khác thông tin hiện tại → 400 `NOTHING_TO_CHANGE`. |
| GET `/admin/audit-logs` | `SYSTEM` | ADM-02 | Xem mục 1. |

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/shop-approvals` | `MODERATION` | SHP-02 | Lọc `status` (`PENDING`, `APPROVED`, `REJECTED`, `REPLACED`), `type` (`REGISTER`, `CHANGE`), `q` (tìm theo tên shop, tên hoặc email chủ shop), phân trang. Hồ sơ cũ nhất lên đầu. |
| GET `/admin/shop-approvals/{approvalId}` | `MODERATION` | SHP-02 | Hồ sơ nhận qua sự kiện, phần thay đổi (nếu là `CHANGE`), lịch sử các phiên bản của shop. |
| POST `/admin/shop-approvals/{approvalId}/decision` | `MODERATION` | SHP-02 | `decision` = `APPROVE` hoặc `REJECT`; `reason` bắt buộc khi từ chối. Admin là chủ shop đó → 403 `SELF_APPROVAL_FORBIDDEN`. Đã quyết → 409 `ALREADY_DECIDED`; shop đã nộp bản mới hơn → 409 `APPLICATION_REPLACED`. Phát `shop_application.decided`, ghi nhật ký. |
| GET `/admin/audit-logs` | `SYSTEM` | ADM-02 | Xem mục 1. |

payment-service chưa có API ở P1 (ngoài `/health`).

### Luồng P1 dùng các API trên

1. Guest đăng ký → nhận mã qua email → xác minh → đăng nhập (hoặc Google).
2. Vào "Shop của tôi": chọn tỉnh/huyện/xã (marketplace), tải logo, nộp hồ sơ → marketplace lưu phiên bản 1 "Chờ duyệt", phát `shop_application.submitted`.
3. approval-service nhận sự kiện, tạo hồ sơ duyệt. Admin `MODERATION` (không phải chủ shop) duyệt hoặc từ chối → phát `shop_application.decided`.
4. marketplace-service áp quyết định nếu đúng phiên bản đang chờ: duyệt thì shop "Đang hoạt động" (vào được Kênh người bán); từ chối thì "Bị từ chối" kèm lý do, seller sửa và nộp lại thành phiên bản mới.
5. Sau khi duyệt: sửa mô tả/logo/SĐT/địa chỉ lấy hàng bằng `PATCH /shops/me` (áp dụng ngay); đổi tên shop hoặc tài khoản ngân hàng bằng `POST /shops/me/change-requests` (đi lại bước 3–4).

Ở P1 seller xem kết quả duyệt trong trang "Shop của tôi"; thông báo trong app có ở P6 (MSG-02).

## 3. Danh sách API P2

P2 (hàng và giỏ): SHP-04, CAT-01..04, INV-01, SRC-01, CRT-01, VCH-01. Mục tiêu: hai shop có hàng; buyer tìm và thêm hàng của cả hai vào giỏ. Các lựa chọn của chủ đồ án (10/10): danh mục công nghệ + vài ngành khác; **đăng là bán ngay** (không duyệt sản phẩm); voucher **chỉ tạo ở P2, áp vào đơn ở P3**; voucher giảm **số tiền** hoặc **% có trần**; **phải đăng nhập** mới thêm vào giỏ; shop bị đình chỉ thì **ẩn hàng, seller vẫn sửa được**.

### Quy tắc chung của P2

- **Hàng đang bán** = sản phẩm `ACTIVE` của shop `ACTIVE`. Mọi API công khai chỉ trả hàng đang bán; sản phẩm khác trả 404.
- **Còn bán được** của một biến thể = `stock - reserved` (`reserved` là lượng đang giữ cho đơn trả trước chưa thanh toán, có từ P3). API công khai chỉ trả số còn bán được, không trả `reserved`.
- **Danh mục 2 cấp**, sản phẩm gắn danh mục cấp 2. Danh mục ẩn không hiện trên menu và không chọn được cho sản phẩm mới; sản phẩm đã gắn vẫn bán bình thường.
- **Biến thể**: tối đa 2 nhóm (ví dụ Màu, Dung lượng) × 10 lựa chọn, mỗi tổ hợp là một SKU có giá và tồn riêng, không trùng tổ hợp (409 `DUPLICATE_VARIANT`). Sản phẩm không có nhóm nào thì có đúng 1 SKU.
- **Ảnh**: bộ ảnh chung tối đa 9 + mỗi lựa chọn của nhóm 1 được 1 ảnh riêng (ảnh theo màu). Cần ít nhất 1 ảnh bất kỳ, chung hoặc theo lựa chọn (05/12/2026); chỉ có ảnh theo màu thì thẻ sản phẩm lấy ảnh đầu tiên.
- **Bỏ một biến thể** khi sửa sản phẩm: nếu đang có lượng giữ cho đơn → 409 `VARIANT_RESERVED`; ngược lại biến thể chuyển `active = false` (không xóa dòng, để đơn cũ còn tham chiếu). Thêm lại đúng tổ hợp đó thì bật lại dòng cũ.
- **Tồn kho** chỉ đổi qua API điều chỉnh tồn (mỗi lần một dòng `stock_history`), trừ tồn ban đầu khi tạo biến thể mới (cũng ghi lịch sử "Nhập ban đầu"). Tồn sau điều chỉnh không được nhỏ hơn lượng đang giữ (409 `STOCK_BELOW_RESERVED`).
- **Shop bị đình chỉ** (`SUSPENDED`): hàng biến mất khỏi tìm kiếm, trang sản phẩm 404, dòng giỏ hiện "Không còn bán". Trang shop vẫn mở được và ghi "Shop đang tạm ngừng bán". Seller vẫn vào Kênh người bán, sửa sản phẩm, tồn, voucher. Shop chưa được duyệt dùng API seller → 409 `SHOP_NOT_ACTIVE`.
- **Con số cấu hình** (đọc từ `.env` của marketplace, có mặc định trong code): ảnh sản phẩm tối đa 5 MB, 9 ảnh chung; 2 nhóm × 10 lựa chọn; giá 1.000đ–500.000.000đ; khối lượng 1–30.000 g; tồn mỗi biến thể tối đa 999.999; giỏ tối đa 100 dòng; voucher dài tối đa 180 ngày.

### marketplace-service (`/api/market/v1`)

**Danh mục**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/categories` | Mọi người | CAT-01 | Cây danh mục chưa ẩn: cấp 1 kèm `children` (cấp 2), theo `sort`. Mỗi mục có `id`, `name`, `slug`, `icon` (tên icon lucide). Không cần đăng nhập. |
| GET `/admin/categories` | `MODERATION` | CAT-01 | Cả danh mục ẩn, kèm số sản phẩm của từng danh mục (mọi trạng thái; danh mục cấp 1 là tổng của các con). Dạng cây như `GET /categories`. |
| POST `/admin/categories` | `MODERATION` | CAT-01 | `name`, `slug` (chữ thường không dấu, gạch nối; trùng → 409 `SLUG_TAKEN`), `parentId` (trống = cấp 1; cha phải là cấp 1 → 400 `INVALID_PARENT`), `icon`, `sort`. Ghi nhật ký. |
| PATCH `/admin/categories/{categoryId}` | `MODERATION` | CAT-01 | Sửa tên, slug, icon, thứ tự, `hidden`, chuyển danh mục cấp 2 sang cấp 1 khác. Danh mục cấp 1 đang có con không đổi thành cấp 2 (409 `CATEGORY_HAS_CHILDREN`); `parentId: null` đưa danh mục cấp 2 lên cấp 1, chỉ khi chưa có sản phẩm gắn (409 `CATEGORY_IN_USE`). Ghi nhật ký. |
| DELETE `/admin/categories/{categoryId}` | `MODERATION` | CAT-01 | Chỉ xóa được khi không có danh mục con và chưa sản phẩm nào gắn (409 `CATEGORY_IN_USE`, gợi ý ẩn thay vì xóa). Ghi nhật ký. |

**Sản phẩm của seller**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/uploads/product-image` | Chủ shop | CAT-02 | Như logo shop (JPG/PNG/WebP nhận theo nội dung file) nhưng tối đa 5 MB, lưu ở `product-images/<userId>/...`, trả `{ url }`. Khi lưu sản phẩm, mọi ảnh phải nằm trong thư mục của chính người đó (400 `INVALID_IMAGE_URL`). |
| GET `/shops/me/products` | Chủ shop | CAT-02 | Lọc `status`, `categoryId`, `q` (tên), phân trang, mới sửa lên đầu. Mỗi dòng có ảnh đầu, khoảng giá, tổng tồn, tổng còn bán được, số biến thể, `soldCount`. |
| POST `/shops/me/products` | Chủ shop | CAT-02, CAT-03 | Tên (5–120 ký tự), mô tả (20–5.000), `categoryId` (cấp 2, chưa ẩn → 400 `INVALID_CATEGORY`), khối lượng (g), `option1Name`/`option2Name`, `variants` (`option1Value`, `option2Value`, `price`, `originalPrice` lớn hơn `price` nếu có, `stock` ban đầu), `images` (`url`, `option1Value` nếu là ảnh theo màu). Tạo xong là `ACTIVE` (bán ngay). |
| GET `/shops/me/products/{productId}` | Chủ shop | CAT-02 | Đầy đủ, kể cả `stock`, `reserved` của từng biến thể đang bán (biến thể đã bỏ không trả). Sản phẩm shop khác → 404. |
| PUT `/shops/me/products/{productId}` | Chủ shop | CAT-02, CAT-03 | Gửi lại toàn bộ như khi tạo; biến thể cũ nhận ra bằng `id`. Không đổi tồn của biến thể cũ ở đây (trường `stock` của biến thể có `id` bị bỏ qua; dùng API điều chỉnh tồn). Biến thể mới (không `id`) bắt buộc `stock`. Biến thể bị bỏ: xem quy tắc chung; biến thể không `id` trùng tổ hợp của dòng cũ thì dùng lại dòng đó (giữ tồn cũ). Đổi tên lựa chọn thành đúng tổ hợp của biến thể đã bỏ → 409 `DUPLICATE_VARIANT` (gửi tổ hợp đó không kèm `id` để bật lại). Sai quy tắc nhóm/lựa chọn/ảnh/giá hoặc `id` không thuộc sản phẩm → 400 `VALIDATION_ERROR` (`details.fields`). |
| PATCH `/shops/me/products/{productId}/status` | Chủ shop | CAT-02 | `ACTIVE` ↔ `HIDDEN`. Ẩn không xóa gì; dòng giỏ của người khác hiện "Không còn bán". |
| POST `/shops/me/products/{productId}/variants/{variantId}/stock` | Chủ shop | INV-01 | `change` (số nguyên khác 0, âm là giảm), `reason` (bắt buộc, ví dụ "Nhập thêm lô tháng 10"). Cập nhật bằng một câu SQL có điều kiện nên hai người sửa cùng lúc không làm sai số. Tồn mới < lượng đang giữ (kể cả tồn âm) → 409 `STOCK_BELOW_RESERVED`; vượt 999.999 → 400 `STOCK_TOO_LARGE`. Trả `{ variantId, stock, reserved, available }`. |
| GET `/shops/me/products/{productId}/stock-history` | Chủ shop | INV-01 | Lọc `variantId`, phân trang, mới nhất lên đầu: thay đổi, tồn sau thay đổi, lý do, người làm, lúc nào. |

**Xem hàng (công khai)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/products` | Mọi người | SRC-01, CAT-04 | Tìm và lọc hàng đang bán. Mỗi thẻ có `shop: { id, name, logoUrl, location }` (`location`: tỉnh/thành gửi hàng). `q` (gõ có dấu hay không dấu đều ra, khớp đầu từ: "ip" ra "iPhone"), `categoryId` (cấp 1 thì gồm mọi danh mục con), `minPrice`, `maxPrice` (theo giá thấp nhất của sản phẩm), `shopId`, `sort` = `relevance` (mặc định khi có `q`) \| `newest` (mặc định) \| `price_asc` \| `price_desc` \| `best_selling`, phân trang. Mỗi thẻ có ảnh, tên, giá thấp nhất, giá gốc tương ứng (để hiện nhãn -%), các lựa chọn nhóm 1 (ô chọn phiên bản trên thẻ), `soldCount`, còn hàng hay không, tên shop. |
| GET `/products/{productId}` | Mọi người | CAT-04, CAT-03 | Chi tiết hàng đang bán: ảnh, danh mục (cả cấp 1), các nhóm lựa chọn, từng biến thể với giá, giá gốc, số còn bán được; thông tin shop (tên, logo, số sản phẩm, ngày tham gia). |
| GET `/shops/{shopId}` | Mọi người | CAT-04, SHP-07 | Trang shop: tên, logo, ảnh bìa `coverUrl` (null khi shop chưa đặt), mô tả, tỉnh lấy hàng, số sản phẩm đang bán (0 khi bị đình chỉ), ngày tham gia (lúc hồ sơ mở shop được duyệt), `status` (`ACTIVE` hoặc `SUSPENDED`) và `suspended` (true = hiện "Shop đang tạm ngừng bán"). `categories`: danh mục shop đang bán `[{ id, name, slug, productCount }]`, nhiều sản phẩm trước (rỗng khi bị đình chỉ). Shop chưa được duyệt → 404. Danh sách hàng của shop dùng `GET /products?shopId=` (lọc danh mục bằng `categoryId`). |
| GET `/products` (bộ tìm kiếm) | Mọi người | SRC-02 | Có `q` thì qua bộ tìm kiếm riêng (`docs/phan-tich/15-quyet-dinh-tim-kiem.md`): hiểu viết liền, viết tắt, đồng nghĩa, dung lượng, màu, giá, mới/cũ; sửa chính tả; nới điều kiện khi không có kết quả; chấm điểm khi `sort=relevance`. Tham số thêm (chỉ có tác dụng khi có `q`): `brand`, `location`, `condition` (`new`, `used`), `inStock`, `exact=true` (tìm đúng chữ đã gõ, không sửa, không nới). Kết quả thêm `search: { corrected, understood: [{ kind, label }], relaxed, facets: { brands, locations, conditions, inStock } }`; mỗi bộ lọc đếm trên kết quả đã áp các bộ lọc còn lại. Không có `q` thì không có trường `search`. |
| GET `/products/{productId}/sellers` | Mọi người | CAT-04 | So giá giữa các shop: các sản phẩm cùng danh mục có tên trùng sau khi bỏ phần shop tự thêm (`[Chính hãng VN/A]`, `- Hàng chính hãng`, `cũ đẹp 99%`...), gồm cả sản phẩm đang xem. Mỗi dòng là thẻ sản phẩm, `minPrice`/`maxPrice` chỉ tính phân loại còn hàng, thêm `used` (hàng cũ), `current` (đang xem), `bestPrice` (rẻ nhất trong nhóm cùng tình trạng, còn hàng, cần ít nhất 2 shop). Hàng mới trước hàng cũ, rẻ trước; bỏ shop khác đã hết hàng, tối đa 8 shop khác. Không có shop khác → `[]`; không còn bán → 404. |
| GET `/shops` | Mọi người | CAT-04, SHP-06 | Shop đang hoạt động có ít nhất 1 sản phẩm đang bán, bán chạy trước, có phân trang. `q`: shop khớp tên hoặc có sản phẩm khớp từ khóa đã hiểu (không dấu, viết liền, viết tắt đều ra); shop khớp tên lên đầu. Lọc `location` (nhãn nơi bán, ví dụ `TP.HCM`, `Hà Nội`) và `official=true`; `sort` = `best_selling` (mặc định), `rating` (sao trung bình cao trước) hoặc `newest` (mới mở trước); `products` 0–6: kèm từng ấy sản phẩm bán chạy của mỗi shop (có `q` thì sản phẩm khớp từ khóa đứng trước). Mỗi shop: `id, name, logoUrl, location, ratingAvg, ratingCount, productCount, soldCount, matchedCount, official, followerCount, joinedAt, topProducts[{ id, name, image, minPrice }]`. Kèm `facets`: `locations[{ value, label, count }]` (số shop theo nơi bán, đã áp lọc `official`) và `official` (số shop có nhãn, đã áp lọc `location`). |
| GET `/vouchers/platform` | Mọi người | VCH-01 | Voucher sàn đang chạy và còn lượt, sắp hết hạn trước, dạng như GET `/shops/{shopId}/vouchers` với `shopId = null`. Dùng cho dải "Mã giảm giá" ở trang chủ; voucher sàn áp cho đơn của mọi shop ở bước thanh toán. |
| GET `/shops/{shopId}/vouchers` | Mọi người | VCH-01 | Voucher shop đang chạy và còn lượt, để hiện trên trang shop và trang sản phẩm. P2 chỉ hiện, lưu và áp voucher có ở P3. |

**Giỏ hàng** (phải đăng nhập)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/cart` | Đã đăng nhập | CRT-01 | Giỏ chia theo shop. Mỗi dòng có ảnh (ưu tiên ảnh theo màu), tên, lựa chọn, giá hiện tại, giá gốc, số còn bán được, `selected` và `state`: `OK`, `NOT_ENOUGH_STOCK` (số lượng trong giỏ > còn bán được), `OUT_OF_STOCK`, `UNAVAILABLE` (sản phẩm ẩn, biến thể bị bỏ hoặc shop bị đình chỉ). Kèm tổng tiền (`selectedTotal`) và số dòng (`selectedCount`) của các dòng đang chọn có `state = OK`. Nhóm shop có dòng mới thêm gần nhất đứng trước, trong nhóm dòng mới thêm trước. Giá trong giỏ luôn là giá hiện tại; checkout (P3) kiểm lại lần nữa. |
| GET `/cart/count` | Đã đăng nhập | CRT-01 | `{ count }` = số dòng trong giỏ, cho biểu tượng giỏ trên header. |
| POST `/cart/items` | Đã đăng nhập | CRT-01 | `variantId`, `quantity`. Đã có dòng của biến thể đó thì cộng thêm. Tổng vượt số còn bán được → 409 `NOT_ENOUGH_STOCK` kèm `details.available`; hàng không còn bán → 409 `PRODUCT_UNAVAILABLE`; hàng của shop mình → 409 `OWN_PRODUCT`; giỏ đã đủ 100 dòng → 409 `CART_FULL`; biến thể không có → 404. Trả `{ itemId, quantity, count }`. |
| PATCH `/cart/items/{itemId}` | Đã đăng nhập | CRT-01 | Đổi `quantity` (≥ 1, kiểm như trên), `selected`, hoặc đổi sang biến thể khác của cùng sản phẩm (`variantId`; trùng dòng có sẵn thì gộp; biến thể của sản phẩm khác → 400 `INVALID_VARIANT`). Dòng của người khác → 404. Trả giỏ mới (như GET `/cart`); DELETE và hai API dưới cũng vậy. |
| DELETE `/cart/items/{itemId}` | Đã đăng nhập | CRT-01 | |
| POST `/cart/selection` | Đã đăng nhập | CRT-01 | `{ itemIds, selected }`: chọn/bỏ chọn nhiều dòng (cả shop, cả giỏ). |
| POST `/cart/items/remove` | Đã đăng nhập | CRT-01 | `{ itemIds }`: xóa nhiều dòng một lần (nút "Xóa các mục đã chọn", "Xóa hàng không còn bán"). |

**Voucher** (P2 chỉ tạo và quản lý; áp vào đơn, lưu voucher, trừ lượt có ở P3)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET, POST `/shops/me/vouchers` | Chủ shop | VCH-01 | Danh sách lọc theo `state` (`UPCOMING` sắp diễn ra, `RUNNING` đang chạy, `ENDED` đã kết thúc; tính từ thời gian, không lưu). Tạo: `code` (4–20 chữ in hoa hoặc số, không trùng mã nào trên sàn → 409 `VOUCHER_CODE_TAKEN`), `name`, `discountType` = `AMOUNT` (giảm số tiền) hoặc `PERCENT` (giảm %, 1–90, bắt buộc `maxDiscount`), `value`, `minOrder`, `startAt` (từ bây giờ trở đi), `endAt` (sau `startAt`, dài tối đa 180 ngày), `quantity`, `perUserLimit`. Voucher shop do shop chịu. |
| PUT `/shops/me/vouchers/{voucherId}` | Chủ shop | VCH-01 | Chưa bắt đầu: sửa mọi trường. Đang chạy: chỉ lùi `endAt` về sau và tăng `quantity`, đổi trường khác → 409 `VOUCHER_STARTED`. Đã kết thúc → 409 `VOUCHER_ENDED`. |
| POST `/shops/me/vouchers/{voucherId}/end` | Chủ shop | VCH-01 | Kết thúc sớm (đặt `endAt` = bây giờ; voucher chưa bắt đầu thì `startAt` cũng về bây giờ). Đã kết thúc → 409 `VOUCHER_ENDED`. |
| DELETE `/shops/me/vouchers/{voucherId}` | Chủ shop | VCH-01 | Chỉ xóa voucher chưa bắt đầu (đang chạy → 409 `VOUCHER_STARTED`, đã kết thúc → 409 `VOUCHER_ENDED`). |
| GET, POST `/admin/vouchers`; PUT, DELETE `/admin/vouchers/{voucherId}`; POST `/admin/vouchers/{voucherId}/end` | `FINANCE` | VCH-01 | Voucher sàn (`shop_id` trống), cùng quy tắc như voucher shop. Sàn chịu chi phí. Ghi nhật ký. |

**Shop (admin)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/shops` | `MODERATION` | SHP-04 | Chỉ shop đã duyệt (`ACTIVE`, `SUSPENDED`). Lọc `status`, `q` (tên shop), phân trang, mới nhất trước: tên, logo, mã chủ shop (`ownerId`; marketplace không lưu tên chủ shop), trạng thái, số sản phẩm, ngày duyệt, lý do đình chỉ. |
| GET `/admin/shops/{shopId}` | `MODERATION` | SHP-04 | Thông tin shop đang dùng (số tài khoản chỉ hiện 4 số cuối) + số sản phẩm theo trạng thái. Shop chưa duyệt → 404. Lịch sử đình chỉ lấy từ approval-service. |
| PUT `/admin/shops/{shopId}/official` | `MODERATION` | SHP-05 | Gắn (`official: true`) hoặc gỡ (`false`) nhãn "Chính hãng" cho shop đã duyệt (cả shop đang bị đình chỉ), `reason` bắt buộc, tối đa 500 ký tự. Ghi nhật ký `GRANT_OFFICIAL` / `REVOKE_OFFICIAL` kèm lý do; shop đang đúng trạng thái đó thì không đổi, không ghi thêm nhật ký. Admin là chủ shop → 403 `SELF_MODERATION_FORBIDDEN`; shop chưa duyệt → 404. Trả chi tiết shop như GET `/admin/shops/{shopId}`. GET `/admin/shops` có thêm `official`, `officialAt` và lọc `official=true\|false`. Nhãn hiện công khai: thẻ sản phẩm `shop.official`, GET `/products/{id}` và `/shops/{id}` thêm `official`, GET `/shops` thêm `official`. GET `/products` (có `q`) lọc `official=true`, `search.facets.official` là số sản phẩm của shop có nhãn. |

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/admin/shops/{shopId}/suspend` | `MODERATION` | SHP-04 | `reason` bắt buộc (tối đa 500 ký tự). approval-service biết shop qua hồ sơ đã duyệt (bảng `shop_approvals`), không gọi sang marketplace: shop chưa từng được duyệt → 404. Admin là chủ shop → 403 `SELF_MODERATION_FORBIDDEN`. Đang bị đình chỉ → 409 `ALREADY_SUSPENDED`. Lưu một dòng `violations`, phát `shop_suspension.decided`, ghi nhật ký (cùng một giao dịch, khóa theo shop nên hai admin bấm cùng lúc chỉ một người được). Trả như GET `violations`. |
| POST `/admin/shops/{shopId}/restore` | `MODERATION` | SHP-04 | Như trên; shop không bị đình chỉ → 409 `NOT_SUSPENDED`. |
| GET `/admin/shops/{shopId}/violations` | `MODERATION` | SHP-04 | Lịch sử đình chỉ/khôi phục của shop, mới nhất lên đầu, kèm trạng thái hiện tại (`suspended`). |

Đơn hàng có từ P3, nên ở P2 đình chỉ shop chưa phải xử lý đơn cũ. Cách xử lý đơn đang chạy khi shop bị đình chỉ (SHP-04 "các đơn cũ có cách tiếp tục/hủy") sẽ chốt cùng API P3.

### Luồng P2 dùng các API trên

1. Admin `MODERATION` dựng danh mục (có sẵn bộ danh mục mẫu chạy bằng lệnh seed).
2. Seller tải ảnh, tạo sản phẩm có biến thể (Màu × Dung lượng), nhập tồn ban đầu → hàng lên sàn ngay. Điều chỉnh tồn khi nhập thêm; xem lịch sử.
3. Buyer (hoặc khách) chọn danh mục trên menu hoặc gõ tìm "dien thoai", lọc giá, sắp xếp → mở trang sản phẩm, chọn màu/dung lượng thấy giá và tồn từng biến thể → đăng nhập → thêm vào giỏ. Làm vậy với hàng của shop thứ hai → giỏ hiện 2 nhóm shop.
4. Seller và admin `FINANCE` tạo voucher shop/sàn; voucher shop hiện trên trang shop và trang sản phẩm.
5. Admin đình chỉ một shop (approval-service) → marketplace nhận `shop_suspension.decided`, shop thành `SUSPENDED`, hàng biến mất khỏi tìm kiếm, dòng giỏ thành "Không còn bán". Khôi phục thì hàng hiện lại.

## 4. Danh sách API P3

P3 (đặt hàng và trả trước): ORD-01..05, INV-02, VCH-02, VCH-03 (hủy theo đơn con), SHIP-01, RSK-01, PAY-01..04, REF-01, FIN-03 (chụp phí sàn), ADM-01 (cấu hình chính sách). Mục tiêu: một lần checkout → hai đơn con → trả trước → hủy một đơn con không ảnh hưởng đơn còn lại. Quyết định của vòng này: `docs/phan-tich/10-quyet-dinh-p3.md` (chỉ trả trước VNPay, COD ở P4; hạn bàn giao 48 giờ ở P4; chưa trả thì chỉ hủy cả đơn tổng; shop bị đình chỉ thì hủy đơn chưa bàn giao; không có bước lưu voucher).

### Quy tắc chung của P3

- **Đơn tổng** (`orders`, mã `261011ABC123`) là một lần đặt; **đơn con** (`shop_orders`, mã `261011ABC123-1`, `-2`) là phần của từng shop, mỗi đơn con một vòng đời.
- **Trạng thái đơn con** (STATE-01, phần P3):

  | Trạng thái | Nghĩa | Sang |
  | --- | --- | --- |
  | `PENDING` | Chờ thanh toán và kiểm tra đơn (S1) | `TO_CONFIRM` khi đơn tổng đã trả **và** đã qua kiểm tra; `CANCELLED` |
  | `TO_CONFIRM` | Chờ shop xác nhận, hạn `confirm_hours` (S2) | `CONFIRMED`, `CANCELLED` |
  | `CONFIRMED` | Shop đã xác nhận, chờ giao hàng (S3; P4 nối GHN) | `CANCEL_REQUESTED`, `CANCELLED` |
  | `CANCEL_REQUESTED` | Buyer xin hủy, chờ shop trả lời | `CANCELLED` (shop đồng ý), `CONFIRMED` (shop từ chối) |
  | `CANCELLED` | Đã hủy (kèm `cancelledBy`: `BUYER`, `SELLER`, `ADMIN`, `SYSTEM` và lý do) | |

- **Trạng thái đơn tổng** không lưu, tính từ các đơn con: còn đơn con chưa kết thúc → "Đang xử lý" (`PROCESSING`); tất cả hủy → "Đã hủy" (`CANCELLED`). P4 thêm "Hoàn tất", "Hoàn tất một phần". Đơn tổng lưu riêng `paymentStatus` (`UNPAID`, `PAID`) và `checkStatus` (`PENDING`, `PASSED`, `REJECTED`).
- **Tiền** (số nguyên đồng): tiền hàng của đơn con `subtotal` → trừ voucher shop `shopDiscount` → trừ phần voucher sàn `platformDiscount` → cộng `shippingFee` = `total` (buyer trả). Đơn tổng `total` = tổng các đơn con. Voucher sàn chia theo tỉ lệ tiền hàng sau voucher shop, làm tròn xuống, phần dư vào đơn con lớn nhất. Phí ship không được giảm.
- **Tồn kho** (INV-02): đặt hàng giữ tồn (`reserved += số lượng`, câu SQL có điều kiện "còn bán được ≥ số lượng" nên hai người tranh SKU cuối chỉ một người được); thanh toán xong chốt (`stock -= số lượng`, `reserved -= số lượng`, ghi `stock_history` kèm mã đơn, tăng `soldCount`); hết hạn hoặc hủy trước khi trả thì nhả giữ; hủy sau khi trả thì cộng lại tồn (ghi `stock_history`). Mỗi bước kèm điều kiện trạng thái nên chạy lại không trừ/hoàn hai lần.
- **Voucher** (VCH-02, VCH-03): mỗi đơn con tối đa 1 voucher shop, cả đơn tổng tối đa 1 voucher sàn. Đặt hàng giữ lượt (`used_count + 1` có điều kiện còn lượt, đang chạy; giới hạn mỗi người đếm trên `voucher_usages` chưa trả). Hủy đơn con → trả lượt voucher shop của đơn đó; hủy cả đơn tổng → trả thêm voucher sàn; voucher đã hết hạn thì không trả.
- **Hạn** (cấu hình ở bảng `settings`, xem `docs/phan-tich/10-quyet-dinh-p3.md` mục 3): thanh toán 15 phút, giữ tồn 20 phút, shop xác nhận 24 giờ (tính từ lúc đơn con sang `TO_CONFIRM`), admin duyệt đơn 24 giờ. Job mỗi phút quét đơn quá hạn: chưa trả quá hạn giữ tồn → hủy cả đơn tổng; quá hạn xác nhận → hủy đơn con, hoàn tiền.
- **Ai được hủy** (ORD-05): đơn tổng chưa trả → buyer hoặc admin hủy **cả đơn tổng**. Đã trả: đơn con `PENDING` (đang chờ duyệt) hoặc `TO_CONFIRM` → buyer hủy ngay; `CONFIRMED` → buyer gửi yêu cầu (1 lần), shop đồng ý hoặc từ chối có lý do. Shop hủy có lý do khi `TO_CONFIRM`, `CONFIRMED`, `CANCEL_REQUESTED`. Admin `SUPPORT` hủy mọi đơn con chưa bàn giao (bắt buộc lý do, ghi nhật ký). Hủy đơn con đã trả → payment-service hoàn đúng số buyer đã trả cho đơn con đó.
- **Shop bị đình chỉ** (SHP-04): mọi đơn con chưa bàn giao của shop bị hủy (`SYSTEM`, lý do "Shop tạm ngừng bán"); đơn tổng chưa trả thì hủy cả đơn tổng.
- **Thanh toán** (PAY-01..03): tối đa `max_payment_attempts` lần trong hạn, mỗi lần một mã giao dịch riêng (`vnp_TxnRef`). Còn lần đang chờ (buyer đóng tab VNPay) → bấm lại trả **đúng link cũ**; lần trước "không rõ" → không tạo lần mới (409 `PAYMENT_UNKNOWN`). Chỉ ghi "đã trả" khi IPN hợp lệ (đúng chữ ký, đúng số tiền) hoặc tra cứu VNPay báo thành công; trang web báo thành công không đủ. Tiền về sau khi đơn đã hết hạn/hủy, hoặc trả trùng → tự tạo khoản hoàn.
- **Chế độ VNPay**: `services/payment-service/.env` có `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` → VNPay sandbox. Không có → **MÔ PHỎNG**: link thanh toán trỏ về trang `/thanh-toan/mo-phong` của web, mọi màn hình và log ghi "MÔ PHỎNG".
- **Phí ship** (SHIP-01): có `GHN_TOKEN` → gọi API phí của GHN cho từng đơn con (khối lượng = tổng `weight × số lượng`, từ địa chỉ lấy hàng của shop tới địa chỉ nhận); GHN lỗi → `shipping_fixed_fee` và `shippingFeeSource = FALLBACK` ("phí dự phòng", sàn chịu chênh lệch). Không có token → `shipping_fixed_fee`, `shippingFeeSource = FIXED` ("MÔ PHỎNG: phí cố định, chưa nối GHN"). Phí chốt ở bước xem trước và chép vào đơn con.
- **Chống làm lặp**: xem trước tạo `checkoutId`; đặt hàng gửi lại cùng `checkoutId` trả đơn đã tạo. Tạo lần thanh toán nhận `Idempotency-Key`. IPN/callback trùng, sự kiện trùng không ghi tiền hai lần. Lệnh hoàn có mã riêng, kết quả không rõ thì tra cứu, không gửi lại mù quáng.

### Cấu hình chính sách (cả marketplace, payment, approval)

Mỗi service có cùng 3 API (code chung `SettingsModule` trong `packages/nest-common`) trên bảng `settings` của chính nó:

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/settings` | `SYSTEM`, `FINANCE` | ADM-01 | Mọi con số của service: `key`, tên tiếng Việt, đơn vị, giới hạn `min`/`max`, giá trị đang dùng, phiên bản, lúc có hiệu lực, người sửa. Chưa sửa lần nào thì phiên bản 0 = mặc định trong code. |
| PUT `/admin/settings/{key}` | `SYSTEM` | ADM-01 | `{ value, reason }`. Tạo phiên bản mới có hiệu lực ngay (không sửa dòng cũ), ghi nhật ký. Khóa lạ → 404; ngoài giới hạn → 400 `VALIDATION_ERROR`; bằng giá trị đang dùng → 400 `NOTHING_TO_CHANGE`. Đơn đã đặt giữ con số đã chụp. |
| GET `/admin/settings/{key}/history` | `SYSTEM`, `FINANCE` | ADM-01 | Các phiên bản, mới nhất trước. |

### marketplace-service (`/api/market/v1`)

**Checkout và đặt hàng**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/checkout/preview` | Đã đăng nhập | ORD-01, VCH-02, SHIP-01 | `{ itemIds, addressId?, shopVouchers?: [{ shopId, code }], platformVoucherCode? }`. `itemIds` là các dòng giỏ muốn mua (của chính người gọi). Địa chỉ lấy từ sổ địa chỉ ở user-service (không gửi `addressId` → địa chỉ mặc định; chưa có địa chỉ → 409 `ADDRESS_REQUIRED`; user-service lỗi → 503 `USER_SERVICE_UNAVAILABLE`). Trả bản xem trước chia theo shop: dòng hàng (giá hiện tại), tiền hàng, voucher shop đang áp và **danh sách voucher shop dùng được** (kèm lý do chưa dùng được, ví dụ "Mua thêm 50.000đ"), phí ship và nguồn phí, phần voucher sàn, tổng từng shop; danh sách voucher sàn, tổng cả đơn; `problems` (dòng hết hàng/không còn bán/vượt tồn), `voucherErrors` (mã sai, hết lượt, chưa đủ điều kiện: không áp, không lỗi cả trang); `canPlace`; `checkoutId` (mã phiên) và `expiresAt`. Lưu bản chụp vào `checkouts`. Không có dòng nào → 400 `EMPTY_CHECKOUT`. |
| POST `/orders` | Đã đăng nhập | ORD-01, INV-02, VCH-02 | `{ checkoutId }`. Trong **một giao dịch**: tính lại toàn bộ theo bản xem trước (phí ship và địa chỉ dùng đúng bản chụp), giữ tồn, giữ lượt voucher, tạo đơn tổng + đơn con + dòng hàng, xóa các dòng đã mua khỏi giỏ, phát `order.placed`. Bất kỳ shop nào lỗi → không tạo đơn nào: giá/tồn/voucher khác bản xem trước → 409 `CHECKOUT_CHANGED` (`details.problems`, buyer xem lại); phiên quá hạn → 409 `CHECKOUT_EXPIRED`; phiên của người khác → 404. Gửi lại cùng `checkoutId` (bấm 2 lần, mạng chập) → 200 trả đơn đã tạo. Thành công 201 `{ orderId, code, total, payBefore }`. |
| POST `/orders/{orderId}/pay` | Người mua | PAY-01 | Header `Idempotency-Key`. Đơn chưa trả, chưa hủy, còn hạn → gọi payment-service tạo (hoặc mở lại) lần thanh toán, trả `{ payUrl, attempt, maxAttempts, gateway: VNPAY \| MOCK, payBefore }`. Đã trả/đã hủy/hết hạn → 409 `ORDER_NOT_PAYABLE`; hết lượt → 409 `PAYMENT_ATTEMPTS_EXCEEDED`; lần trước chưa rõ → 409 `PAYMENT_UNKNOWN`; payment-service chưa nhận đơn → 409 `ORDER_NOT_READY` (web thử lại sau 1 giây); payment-service lỗi → 503 `PAYMENT_SERVICE_UNAVAILABLE`. |

**Đơn của người mua**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/orders` | Đã đăng nhập | ORD-02 | Đơn của chính mình, mới nhất trước, phân trang. Lọc `tab` = `ALL` \| `UNPAID` (chưa trả) \| `PROCESSING` (đang chờ duyệt/xác nhận) \| `TO_SHIP` (chờ giao) \| `CANCELLED`. Mỗi đơn tổng kèm các đơn con (shop, dòng hàng, trạng thái, tổng). |
| GET `/orders/{orderId}` | Người mua | ORD-02 | Chi tiết: địa chỉ, tiền từng phần, trạng thái thanh toán/kiểm tra, hạn trả, lịch sử trạng thái từng đơn con, trạng thái hoàn tiền (`refundStatus`). Đơn người khác → 404. |
| POST `/orders/{orderId}/cancel` | Người mua | ORD-05 | `{ reason }`. Chỉ khi đơn tổng **chưa trả**: hủy cả đơn tổng, nhả tồn, trả lượt voucher. Đã trả → 409 `ORDER_ALREADY_PAID` (hủy từng đơn con). Đã hủy → 409 `ORDER_NOT_CANCELLABLE`. |
| POST `/orders/{orderId}/shop-orders/{shopOrderId}/cancel` | Người mua | ORD-05, REF-01 | `{ reason }`. Đơn tổng đã trả. Đơn con `PENDING`/`TO_CONFIRM` → hủy ngay, cộng lại tồn, trả lượt voucher shop, hoàn tiền đơn con đó. `CONFIRMED` → thành `CANCEL_REQUESTED` (chờ shop). Đã xin hủy một lần và bị từ chối → 409 `CANCEL_REQUEST_USED`; trạng thái khác → 409 `ORDER_NOT_CANCELLABLE`; đơn tổng chưa trả → 409 `ORDER_NOT_PAID` (hủy cả đơn). |

**Đơn của shop** (Kênh người bán; shop đã duyệt, kể cả đang bị đình chỉ)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/orders` | Chủ shop | ORD-02 | Lọc `status` (`PENDING`, `TO_CONFIRM`, `CONFIRMED`, `CANCEL_REQUESTED`, `CANCELLED`), `q` (mã đơn con, mã đơn tổng, mã vận đơn GHN theo phần đầu; tên người mua, người nhận, sản phẩm không phân biệt dấu, UX-12), phân trang. Đơn `TO_CONFIRM` sắp hết hạn lên đầu. Kèm số đơn theo từng trạng thái (cho tab). |
| GET `/shops/me/orders/{shopOrderId}` | Chủ shop | ORD-02 | Dòng hàng, địa chỉ nhận, tiền (tiền hàng, voucher shop, **dự kiến nhận** sau phí sàn khi đã trả), hạn xác nhận, lịch sử. Không hiện voucher sàn như khoản trừ của shop (sàn chịu). Đơn shop khác → 404. |
| POST `/shops/me/orders/{shopOrderId}/confirm` | Chủ shop | ORD-03 | `TO_CONFIRM` → `CONFIRMED`. Trạng thái khác → 409 `ORDER_NOT_CONFIRMABLE` (cập nhật có điều kiện nên đua với job hết hạn chỉ một bên thắng). |
| POST `/shops/me/orders/{shopOrderId}/cancel` | Chủ shop | ORD-03, ORD-05 | `{ reason }`. Hủy khi `TO_CONFIRM`, `CONFIRMED`, `CANCEL_REQUESTED`; hoàn tiền, cộng lại tồn. Khác → 409 `ORDER_NOT_CANCELLABLE`. |
| POST `/shops/me/orders/{shopOrderId}/cancel-request/accept` | Chủ shop | ORD-05 | `CANCEL_REQUESTED` → `CANCELLED` (lý do = lý do buyer gửi), hoàn tiền. Khác → 409 `NO_CANCEL_REQUEST`. |
| POST `/shops/me/orders/{shopOrderId}/cancel-request/decline` | Chủ shop | ORD-05 | `{ reason }`. `CANCEL_REQUESTED` → `CONFIRMED`; buyer không gửi lại được. |

**Đơn (admin)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/orders` | `SUPPORT` | ORD-02 | Mọi đơn tổng, lọc `q` (mã đơn tổng/đơn con), `tab` như buyer, phân trang. |
| GET `/admin/orders/{orderId}` | `SUPPORT` | ORD-02 | Như buyer xem, thêm mã người mua và lịch sử ai làm gì. Thanh toán/hoàn tiền xem ở payment-service. |
| POST `/admin/orders/{orderId}/shop-orders/{shopOrderId}/cancel` | `SUPPORT` | ORD-05 | `{ reason }` bắt buộc. Đơn tổng chưa trả → hủy cả đơn tổng; đã trả → hủy đơn con (mọi trạng thái chưa bàn giao). Ghi nhật ký. |

### payment-service (`/api/payment/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/payments` | marketplace (chuyển vé của buyer) | PAY-01 | `{ orderId, clientIp? }`, header `Idempotency-Key`. Số tiền lấy từ bản chép đơn nhận qua `order.placed` (đơn chưa tới → 409 `ORDER_NOT_READY`; không phải đơn của người gọi → 404). Tạo lần thanh toán mới (mã `vnp_TxnRef` riêng) hoặc trả lại lần đang chờ. Lỗi như `POST /orders/{orderId}/pay`. Hạn link VNPay = hạn thanh toán của đơn. |
| GET `/orders/{orderId}/payment` | Người mua | PAY-01 | `{ status: UNPAID \| PAID \| EXPIRED \| CANCELLED, attempts, maxAttempts, payBefore, gateway, lastAttempt }` cho trang kết quả thanh toán. |
| POST `/payments/return` | Người mua | PAY-02 | Web gửi lại các tham số VNPay gắn vào đường dẫn quay về. Kiểm chữ ký; báo thành công thì **tra cứu VNPay** trước khi ghi đã trả; buyer bấm Hủy/thanh toán lỗi → lần đó thất bại. Trả `{ orderId, status }`. Chữ ký sai → 400 `INVALID_SIGNATURE`. |
| GET `/webhooks/vnpay/ipn` | VNPay (công khai) | PAY-02, PAY-03 | Kiểm chữ ký, mã giao dịch, số tiền rồi mới ghi; trả `{ RspCode, Message }` theo tài liệu VNPay (`00` xác nhận, `01` không có giao dịch, `02` đã xử lý, `04` sai số tiền, `97` sai chữ ký). Gửi trùng → `02`, không ghi lại. |
| GET, POST `/mock-gateway/payments/{ref}` | Trang mô phỏng (công khai) | PAY-01 | **Chỉ khi chạy MÔ PHỎNG** (có khóa VNPay → 404). GET: số tiền, mã đơn. POST `{ result: SUCCESS \| FAILED \| PAID_NO_NOTICE }`: như VNPay báo thành công/thất bại, hoặc "trả tiền nhưng mất tin báo" để job tra cứu tự tìm ra. Trả `{ returnUrl }` để web chuyển buyer về trang kết quả. |
| GET `/admin/orders/{orderId}/payments` | `SUPPORT`, `FINANCE` | PAY-04, REF-01 | Các lần thanh toán, phân bổ tiền từng đơn con (buyer trả, phí sàn, seller nhận), các khoản hoàn. |
| GET `/admin/refunds` | `FINANCE` | REF-01 | Lọc `status` (`PENDING`, `FAILED`, `UNKNOWN`, `NEEDS_MANUAL`, `SUCCEEDED`, `MANUAL_DONE`), phân trang, mới nhất trước (trang admin mở sẵn lọc `NEEDS_MANUAL`). |
| POST `/admin/uploads/refund-receipt` | `FINANCE` | REF-01 | Ảnh biên lai (JPG/PNG/WebP, tối đa 5 MB) lưu bucket riêng tư, trả `{ key }`. |
| GET `/admin/refunds/{refundId}/receipt` | `FINANCE` | REF-01 | Xem ảnh biên lai. |
| POST `/admin/refunds/{refundId}/manual` | `FINANCE` | REF-01 | `{ transferCode, receiptKey, note? }`. Chỉ khoản `NEEDS_MANUAL` → `MANUAL_DONE`, phát `refund.updated`, ghi nhật ký. Khác → 409 `REFUND_NOT_MANUAL`. |

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/order-checks` | `FINANCE` | RSK-01 | Lọc `status` (`PENDING` mặc định, `PASSED`, `REJECTED`, `TIMEOUT`, `CANCELLED`), phân trang; đơn chờ lâu nhất lên đầu, kèm hạn tự hủy. |
| GET `/admin/order-checks/{checkId}` | `FINANCE` | RSK-01 | Đơn nhận qua `order.placed` (người mua, các shop, dòng hàng, tổng), luật đã chạm kèm ngưỡng lúc đó, **lịch sử mua của buyer** (số đơn, tổng tiền, số đơn bị từ chối). |
| POST `/admin/order-checks/{checkId}/decision` | `FINANCE` | RSK-01 | `{ decision: APPROVE \| REJECT, reason }` (lý do bắt buộc khi từ chối). Admin là người mua hoặc chủ một shop trong đơn → 403 `SELF_APPROVAL_FORBIDDEN`. Không còn chờ → 409 `ALREADY_DECIDED`. Phát `order_check.decided`, ghi nhật ký. Không bao giờ tự duyệt: quá `review_timeout_hours` → `TIMEOUT`, đơn bị hủy. |

### Luồng P3 dùng các API trên

1. Buyer chọn các dòng của shop A và shop B trong giỏ → **Mua hàng** → web gọi `POST /checkout/preview` (địa chỉ mặc định, voucher shop, voucher sàn) → xem tiền tách theo shop.
2. Bấm **Đặt hàng** → `POST /orders` → marketplace giữ tồn, giữ lượt voucher, tạo đơn tổng + 2 đơn con, phát `order.placed`.
3. approval-service chạy luật: đơn < 10 triệu → `order_check.decided` PASSED ngay; đơn lớn → chờ admin `FINANCE` duyệt (song song với thanh toán).
4. Web gọi `POST /orders/{id}/pay` → chuyển buyer sang VNPay (hoặc trang MÔ PHỎNG) → trả tiền → VNPay báo IPN / buyer quay về trang kết quả → payment-service xác minh, ghi đã trả, phát `payment.succeeded` (kèm phí sàn từng đơn con).
5. marketplace chốt tồn; đơn đã trả và đã qua kiểm tra → 2 đơn con thành **Chờ shop xác nhận** (hạn 24 giờ).
6. Buyer hủy đơn con của shop B → marketplace cộng lại tồn, trả lượt voucher shop B, phát `shop_order.cancelled` → payment-service hoàn đúng phần đơn con B → `refund.updated`. Đơn con A không đổi; shop A xác nhận → **Chờ giao hàng**.

## 5. Danh sách API P4

P4 (giao hàng và đối soát): ORD-03 (bàn giao), SHIP-02..05, COD-01, COD-02, PAY-05, FIN-01, FIN-02 (phần P4). Mục tiêu: theo dõi đầy đủ hàng và tiền; tiền COD chưa đối soát không được coi là đã về sàn. Quyết định của vòng này: `docs/phan-tich/11-quyet-dinh-p4.md` (GHN mô phỏng khi chưa có token, xác nhận = tạo vận đơn, giao thất bại tối đa 3 lần, shop chọn nhập lại kho từng dòng, COD do shop bật/tắt, file đối soát COD dạng Excel/CSV theo mẫu GHN).

### Quy tắc chung của P4

- **Trạng thái đơn con** (bổ sung vào bảng ở mục 4):

  | Trạng thái | Nghĩa | Sang |
  | --- | --- | --- |
  | `CONFIRMED` | Shop đã xác nhận, vận đơn đã tạo, chờ GHN lấy hàng (hạn `handover_hours` tính từ lúc sang `TO_CONFIRM`) | `SHIPPING`, `CANCEL_REQUESTED`, `CANCELLED` |
  | `SHIPPING` | GHN đã lấy hàng, đang giao | `DELIVERED`, `RETURNING`, `INCIDENT` |
  | `DELIVERED` | GHN giao thành công; bắt đầu `complete_days` ngày (hạn trả hàng ở P5) | `COMPLETED` |
  | `COMPLETED` | Hoàn tất (hết hạn, hoặc người mua bấm "Đã nhận, không trả") | |
  | `RETURNING` | Giao thất bại lần cuối, GHN đang hoàn kiện về shop | `RETURNED`, `INCIDENT` |
  | `RETURNED` | GHN báo đã hoàn kiện, chờ shop xác nhận đã nhận | `FAILED` |
  | `FAILED` | Đóng: giao thất bại (shop đã nhận kiện, hoặc quá `return_close_days` ngày) | |
  | `INCIDENT` | GHN báo thất lạc/hư hỏng, chờ admin `SUPPORT` xác nhận | `INCIDENT_RESOLVED` |
  | `INCIDENT_RESOLVED` | Đóng: sự cố đã xác nhận | |

- **Trạng thái đơn tổng** thêm: tất cả hoàn tất → `COMPLETED`; có đơn con hoàn tất và có đơn con hủy/thất bại/sự cố → `PARTIALLY_COMPLETED`; không có đơn con nào hoàn tất mà tất cả đã đóng → `CANCELLED`.
- **Vận đơn** (`shipments`, SHIP-02): mỗi đơn con một vận đơn, `client_order_code` gửi GHN là mã đơn con nên gửi lại không tạo vận đơn thứ hai. Trạng thái vận đơn: `CREATING` (đang tạo), `UNKNOWN` (tạo bị lỗi mạng, job tra cứu GHN theo mã đơn con), `CREATE_FAILED` (GHN từ chối, seller bấm tạo lại), `READY_TO_PICK`, `PICKED` (đang giao), `DELIVERED`, `RETURNING`, `RETURNED`, `CANCELLED`, `LOST`.
- **Trạng thái GHN báo về** (SHIP-03, bảng ở sơ đồ 04): `ready_to_pick`, `picking` → chờ lấy hàng; `picked`, `storing`, `transporting`, `sorting`, `delivering`, `money_collect_delivering` → đang giao; `delivery_fail` → giao thất bại một lần (đếm); `delivered` → đã giao; `waiting_to_return`, `return`, `return_transporting`, `return_sorting`, `returning` → đang hoàn kiện; `returned` → đã hoàn kiện; `cancel` → hủy; `lost`, `damage`, `exception`, `return_fail` → sự cố. Mỗi tin ghi một dòng `shipment_history` (trùng thì bỏ qua); trạng thái chỉ đi tiến, tin cũ tới sau không làm lùi.
- **Hủy sau khi đã có vận đơn**: hủy vận đơn GHN trước; GHN đã lấy hàng → 409 `ALREADY_PICKED_UP`. Tin "đã lấy hàng" tới khi đơn đang `CANCEL_REQUESTED` → yêu cầu hủy hết hiệu lực, đơn sang `SHIPPING`.
- **Giao thất bại lần cuối** (sang `RETURNING`): đơn trả trước được hoàn ngay tiền hàng sau voucher (`total - shippingFee`); COD không có gì để hoàn; sàn chịu phí hoàn. Shop xác nhận nhận kiện (`RETURNED` → `FAILED`) và chọn nhập lại kho từng dòng; quá hạn thì tự đóng, không cộng kho.
- **Sự cố GHN**: admin `SUPPORT` xác nhận → đơn trả trước hoàn đủ `total`; seller được đền `sellerAmount` vào ngăn khả dụng.
- **COD** (COD-01): chỉ chọn được khi mọi shop trong đơn có `codEnabled = true`. Đặt hàng COD trừ tồn ngay (không giữ), không có hạn thanh toán; đơn tổng `paymentStatus = COD`; mỗi đơn con thu hộ `codAmount = total`. Đơn từ 3 triệu cần duyệt (luật có sẵn).
- **Tiền seller** (FIN-01, FIN-02): ví 3 ngăn `pending` (đang giữ), `available` (khả dụng), `locked` (P5). Mỗi biến động một dòng `wallet_transactions`, không sửa hay xóa dòng cũ; số dư mỗi ngăn không bao giờ âm. Vào `pending`: trả trước khi đã thanh toán, COD khi đã giao. Sang `available`: đơn con hoàn tất **và** tiền đã về sàn (trả trước: đã thu; COD: đã đối soát). Hủy/thất bại sau khi đã vào `pending` → dòng trừ lại.
- **Con số cấu hình mới**: `handover_hours` (48), `max_delivery_attempts` (3), `complete_days` (7), `return_close_days` (7).

### marketplace-service (`/api/market/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/checkout/preview` (bổ sung) | Đã đăng nhập | COD-01 | Nhận thêm `paymentMethod` = `VNPAY` (mặc định) \| `COD`; trả `codAvailable` (mọi shop nhận COD). Chọn COD khi có shop không nhận → `problems` ghi rõ shop nào, `canPlace = false`. |
| POST `/orders` (bổ sung) | Đã đăng nhập | ORD-01, COD-01 | Đơn COD: trừ tồn ngay (câu SQL có điều kiện còn đủ hàng), ghi `stock_history`, không có hạn thanh toán; `POST /orders/{id}/pay` → 409 `ORDER_NOT_PAYABLE`. |
| PATCH `/shops/me` (bổ sung) | Chủ shop | COD-01 | Thêm `codEnabled` (bật/tắt nhận COD), áp dụng cho đơn đặt sau đó. |
| POST `/shops/me/orders/{shopOrderId}/confirm` (đổi) | Chủ shop | ORD-03, SHIP-02 | "Xác nhận và giao cho GHN": `TO_CONFIRM` → `CONFIRMED` và tạo vận đơn (khối lượng cộng từ sản phẩm, COD thì kèm tiền thu hộ). GHN lỗi thì đơn vẫn xác nhận, vận đơn ở `CREATE_FAILED`/`UNKNOWN`; trả đơn kèm `shipment`. |
| POST `/shops/me/orders/{shopOrderId}/shipment/retry` | Chủ shop | SHIP-02 | Tạo lại vận đơn khi đang `CREATE_FAILED`. Trạng thái khác → 409 `SHIPMENT_NOT_RETRYABLE`. |
| POST `/shops/me/orders/{shopOrderId}/return-received` | Chủ shop | SHIP-04 | `{ restockItemIds }`: các dòng hàng nhập lại kho (mỗi dòng cộng tồn, ghi `stock_history`). Chỉ khi `RETURNED` → `FAILED`; khác → 409 `ORDER_NOT_RETURNED`. |
| POST `/orders/{orderId}/shop-orders/{shopOrderId}/received` | Người mua | ORD-02 | "Đã nhận, không trả hàng": `DELIVERED` → `COMPLETED` ngay. Khác → 409 `ORDER_NOT_DELIVERED`. |
| GET `/orders/{orderId}`, `/shops/me/orders/{id}`, `/admin/orders/{orderId}` (bổ sung) | | SHIP-03 | Mỗi đơn con có thêm `shipment` (mã vận đơn, trạng thái, số lần giao thất bại, phí GHN, `simulated`) và `tracking` (các mốc GHN, mới nhất trước). |
| POST `/webhooks/ghn?token=` | GHN (công khai) | SHIP-03 | Tin trạng thái từ GHN thật. Sai `token` → 401. Trả 200 cả khi bỏ qua (tin trùng, vận đơn lạ) để GHN không gửi lại mãi. |
| GET `/admin/carrier-simulator` | `SUPPORT` | SHIP-03 | Trang **Thử GHN** (`/quan-tri/thu-ghn`). Có khi chạy MÔ PHỎNG (chưa có `GHN_TOKEN`) hoặc dùng **GHN môi trường dev** (`GHN_API_URL` có `//dev-`): GHN dev không tự chuyển trạng thái vận đơn và không có API để chuyển thay. GHN chính thức → 404. Vận đơn chưa kết thúc, lọc `status`, kèm các bước bấm được tiếp theo. |
| POST `/admin/carrier-simulator/{shipmentId}/events` | `SUPPORT` | SHIP-03, SHIP-04 | `{ event }` = `PICKED` \| `DELIVERY_FAILED` \| `DELIVERED` \| `RETURN` \| `RETURNED` \| `LOST`. Đi đúng đường xử lý như webhook GHN; hành trình ghi nguồn `MOCK`, ghi chú "MÔ PHỎNG" hoặc "THỬ GHN, môi trường dev"; ghi nhật ký admin `CARRIER_TEST_EVENT`. Giao thất bại đủ `max_delivery_attempts` lần thì tự sang hoàn hàng. Bước không hợp lệ → 409 `INVALID_CARRIER_EVENT`. |
| POST `/admin/orders/{orderId}/shop-orders/{shopOrderId}/incident` | `SUPPORT` | SHIP-04 | `{ note }`: xác nhận sự cố GHN; chỉ khi `INCIDENT` → `INCIDENT_RESOLVED`; phát `shop_order.incident_confirmed`; ghi nhật ký. Khác → 409 `NO_INCIDENT`. |
| GET `/admin/orders?tab=INCIDENT` (bổ sung) | `SUPPORT` | SHIP-04 | Thêm tab đơn có sự cố chờ xác nhận. |

### payment-service (`/api/payment/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/wallet` | Chủ shop | FIN-01 | Số dư `pending`, `available`, `locked` của shop người gọi (nhận ra qua chủ shop lưu từ `order.placed`); chưa có đơn nào thì trả số 0 (`shopId = null`). Kèm `pendingWaitingCompletion` (đang giữ vì đơn chưa hoàn tất) và `pendingWaitingCod` (đã hoàn tất, chờ đối soát COD). |
| GET `/shops/me/wallet/transactions` | Chủ shop | FIN-01 | Lịch sử biến động, mới nhất trước, phân trang: loại, số tiền, từ ngăn nào sang ngăn nào, mã đơn con. |
| GET `/shops/me/earnings` | Chủ shop | FIN-01, FIN-02 | Tiền từng đơn con: tiền hàng, voucher shop, phí sàn, seller nhận, trạng thái (`UNPAID`, `HELD`, `AVAILABLE`, `CANCELLED`, `FAILED`, `COMPENSATED`...), lý do chưa khả dụng (chưa hoàn tất / chưa đối soát COD). Lọc `status`, phân trang. |
| GET `/admin/cod-reconciliations` | `FINANCE` | COD-02 | Các lần nhập file đối soát: tên file, người tải, số dòng khớp/lệch/trùng/không tìm thấy, tổng tiền COD. |
| POST `/admin/cod-reconciliations` | `FINANCE` | COD-02, SHIP-05 | Tải file `.xlsx` hoặc `.csv` (tối đa 5 MB). Nhận diện cột theo tiêu đề (mã vận đơn, tiền thu hộ, phí giao, phí hoàn). Mỗi dòng: khớp mã vận đơn và số tiền → **khớp** (tiền COD của đơn con coi là đã về sàn, xét chuyển khả dụng); lệch tiền → **lệch**; vận đơn đã đối soát → **trùng** (không cộng lần nữa); không có → **không tìm thấy**; chưa giao → **chưa giao**. Cùng một file (mã băm) đã nhập → 409 `FILE_ALREADY_IMPORTED`. Thiếu cột bắt buộc, sai định dạng → 400 `INVALID_RECONCILIATION_FILE`; quá 5 MB → 400 `FILE_TOO_LARGE`. Đơn trả trước có trong file (tiền thu hộ 0) chỉ dùng để đối soát phí ship. Ghi nhật ký. |
| GET `/admin/cod-reconciliations/{id}` | `FINANCE` | COD-02, SHIP-05 | Các dòng: mã vận đơn, đơn con, tiền COD theo GHN và theo sàn, phí ship đã thu của người mua, phí GHN, phí hoàn, chênh lệch sàn chịu, kết quả, ghi chú xử lý. |
| POST `/admin/cod-reconciliations/items/{itemId}/resolve` | `FINANCE` | COD-02 | `{ accept, note }`: dòng lệch → `accept = true` thì chấp nhận số GHN, coi tiền đã về; `false` thì chỉ ghi chú. Ghi nhật ký. Dòng không lệch → 409 `ITEM_NOT_MISMATCHED`. |
| GET `/admin/cod-reconciliations/template` | `FINANCE` | COD-02 | Tải file Excel mẫu (các cột hệ thống đọc được). |
| GET `/admin/cod-reconciliations/simulated-file` | `FINANCE` | COD-02 | File Excel **MÔ PHỎNG** "GHN chuyển tiền" gồm các đơn COD đã giao chưa đối soát, để demo khi chưa có file thật. |
| GET `/admin/vnpay-reconciliation` | `FINANCE` | PAY-05 | Các khoản cần xem: giao dịch "chưa rõ", giao dịch tra cứu lại không khớp (số tiền/trạng thái), tiền về muộn/trùng đã tạo khoản hoàn, khoản hoàn chưa rõ hoặc chờ hoàn tay; kèm lần chạy đối soát gần nhất. |
| POST `/admin/vnpay-reconciliation/run` | `FINANCE` | PAY-05 | Chạy ngay việc đối soát (bình thường chạy mỗi đêm). |
| POST `/admin/vnpay-reconciliation/payments/{paymentId}/note` | `FINANCE` | PAY-05 | `{ note }`: ghi chú xử lý khoản lệch, đánh dấu đã xử lý. Ghi nhật ký. Giao dịch bình thường hoặc còn "chưa rõ" (job đang tra cứu) → 409 `NOT_RECONCILE_EXCEPTION`. |

### Luồng P4 dùng các API trên

1. Đơn đã qua kiểm tra (và đã trả nếu trả trước) ở "Chờ shop xác nhận". Seller bấm **Xác nhận và giao cho GHN** → vận đơn được tạo (MÔ PHỎNG khi chưa có token).
2. Admin `SUPPORT` gọi API `/admin/carrier-simulator` (trang Thử GHN trong khu quản trị) với mốc "Đã lấy hàng" → đơn "Đang giao"; bấm "Đã giao" → đơn "Đã giao", người mua thấy nút "Đã nhận hàng". Đơn COD lúc này vào ngăn đang giữ của seller.
3. Người mua bấm "Đã nhận hàng" (hoặc đủ 7 ngày) → đơn hoàn tất → tiền trả trước chuyển sang khả dụng; tiền COD chờ đối soát.
4. Admin `FINANCE` tải file đối soát COD (hoặc file MÔ PHỎNG) → các dòng khớp làm tiền COD thành khả dụng; dòng lệch được ghi chú xử lý.
5. Nhánh lỗi: bấm "Giao thất bại" đủ 3 lần → hoàn kiện, người mua trả trước được hoàn tiền hàng; "Đã hoàn" → seller xác nhận nhận kiện, chọn nhập lại kho. "Thất lạc" → admin xác nhận sự cố, người mua được hoàn, seller được đền.

## 6. Danh sách API P5

P5 (hậu mãi và rút tiền): RET-01..04, DIS-01, DIS-02, REF-02, VCH-03 (phần trả hàng), FIN-02 (chặn tiền khi có hồ sơ mở), FIN-03 (đảo phí theo phần hoàn), FIN-04..06. Mục tiêu: một yêu cầu trả hàng chạy tới kết thúc; một yêu cầu rút có nguồn tiền, quyết định và kết quả thực hiện rõ. Quyết định của vòng này: `docs/phan-tich/12-quyet-dinh-p5.md` (chỉ trả hàng vì lỗi hàng/shop, sàn tạo vận đơn trả GHN và chịu phí, hoàn tiền sau khi shop nhận hàng, không hoàn phí ship chiều đi, shop quá hạn thì tự chấp nhận, admin `SUPPORT` phân xử, COD hoàn bằng chuyển khoản tay, điều chỉnh sau giải ngân cần admin thứ hai duyệt).

### Quy tắc chung của P5

- **Yêu cầu trả hàng** (`returns`, mã = mã đơn con + `-TH`): mỗi đơn con tối đa một yêu cầu, gồm một hay nhiều món với số lượng trả từng món. Gửi được khi đơn con "Đã giao" và chưa tới `completeBefore`. Lý do: mã trong danh sách `RETURN` admin đặt (ADM-07, mục 18); mặc định `DEFECTIVE` (hàng lỗi, không hoạt động), `DAMAGED` (hư hỏng, bể vỡ), `WRONG_ITEM` (giao sai mẫu, màu, size), `MISSING` (thiếu hàng, phụ kiện), `NOT_AS_DESCRIBED` (không đúng mô tả), `COUNTERFEIT` (hàng giả). Bắt buộc mô tả (20–1000 ký tự) và 1–6 ảnh.
- **Trạng thái** (STATE-03, bảng đầy đủ ở `docs/phan-tich/12-quyet-dinh-p5.md` mục 3): `REQUESTED` → `SHIPPING_BACK` → `RECEIVED` → `REFUNDING` → `REFUNDED`; nhánh `REJECTED` → `DISPUTED`; kết thúc không hoàn `CLOSED`, hủy `CANCELLED`.
- **Hạn** (bảng `settings` của marketplace): shop trả lời `return_response_hours` (48), quá hạn tự chấp nhận (lý do `MISSING` thì hoàn ngay không cần gửi trả); người mua giao hàng cho GHN `return_ship_days` (3), quá hạn mà GHN chưa lấy hàng thì hủy yêu cầu; shop kiểm hàng `return_inspect_hours` (48), quá hạn tự hoàn tiền, không cộng kho; người mua khiếu nại `return_dispute_hours` (48), quá hạn thì đóng. Job mỗi phút quét các hạn này, khóa theo đơn và kiểm lại trạng thái nên chạy lại không có tác động mới.
- **Đơn con trong lúc trả hàng**: giữ "Đã giao", không tự hoàn tất, người mua không bấm "Đã nhận" được (409 `RETURN_IN_PROGRESS`). Yêu cầu kết thúc (quyết hoàn tiền, đóng, hủy) thì đơn con hoàn tất ngay và `shop_order.completed` mang mã yêu cầu.
- **Tiền hoàn** (REF-02, VCH-03): món trả `k` cái của dòng có giá `p`, số lượng `q`, phần giảm giá của dòng `d` (voucher shop + phần voucher sàn chia cho dòng lúc đặt): tiền hoàn = `p × k − ⌈d × k / q⌉`. Phần seller bị trừ của món đó = `p × k − ⌈ds × k / q⌉` với `ds` là phần voucher shop của dòng. Không hoàn phí ship chiều đi, không trả lượt voucher. Admin quyết hoàn một phần `X`: seller bị trừ `⌊phần seller × X / số hoàn tối đa⌋`. payment-service tính lại phí sàn trên tiền hàng còn lại của đơn con (FIN-03) và không cho tổng tiền hoàn của đơn con vượt số người mua đã trả.
- **Kho**: shop chọn dòng nhập lại kho lúc kiểm hàng (ghi `stock_history`), độc lập với hoàn tiền. Món được hoàn đủ tiền thì `returned_quantity` tăng và "đã bán" giảm.
- **Vận đơn trả** (RET-03): mỗi đơn con một vận đơn loại `RETURN`, mã gửi GHN là mã yêu cầu; lấy ở địa chỉ nhận hàng của đơn, giao về địa chỉ lấy hàng của shop, không thu hộ, sàn trả phí. GHN báo đã lấy → vẫn `SHIPPING_BACK` (hết hạn 3 ngày); báo đã giao tới shop → `RECEIVED`; báo thất lạc/hư hỏng → chờ admin `SUPPORT` xác nhận (người mua được hoàn đủ, seller không bị trừ).
- **Ảnh bằng chứng** lưu MinIO bucket riêng tư của marketplace; chỉ người mua, chủ shop của yêu cầu đó và admin `SUPPORT` xem được.
- **Chặn tiền seller** (FIN-02, SEQ-04): khi có yêu cầu đang mở, payment-service không chuyển tiền đơn con đó sang khả dụng; khi nhận kết quả (`return.resolved`) thì trừ phần hoàn khỏi ngăn đang giữ rồi mới xét chuyển phần còn lại.
- **Rút tiền** (FIN-04..06): tối thiểu `withdraw_min_amount` (50.000đ), không giới hạn trên, mỗi shop chỉ một yêu cầu đang xử lý. Gửi yêu cầu = khóa tiền (khả dụng → đang khóa). Admin `FINANCE` duyệt ở approval-service; payment-service kiểm lại yêu cầu còn chờ rồi mới áp. Đã duyệt thì admin `FINANCE` chuyển khoản ngoài hệ thống, nhập mã giao dịch + ảnh biên lai → "đã chi" (trừ ngăn đang khóa). Từ chối, seller hủy, chuyển lỗi → mở khóa đúng một lần. Chủ shop không tự duyệt, không tự chi.
- **Điều chỉnh sau giải ngân** (DIS-02): admin `FINANCE` lập đề nghị cho một đơn con (cộng/trừ ngăn khả dụng của shop, hoàn thêm cho người mua bằng chuyển khoản); một admin `FINANCE` khác duyệt; payment-service thực thi tất cả hoặc không (không đủ số dư khả dụng hoặc hoàn vượt số đã trả → không thực thi, báo lý do).

### marketplace-service (`/api/market/v1`)

**Trả hàng (người mua)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/uploads/return-image` | Đã đăng nhập | RET-01, DIS-01 | Ảnh bằng chứng (JPG/PNG/WebP nhận theo nội dung file, tối đa 5 MB), lưu bucket riêng tư ở `return-images/<userId>/...`, trả `{ key }`. Lỗi như ảnh sản phẩm. |
| GET `/return-images/{ownerId}/{file}` | Người mua, chủ shop của yêu cầu, `SUPPORT` | RET-01, DIS-01 | Nội dung ảnh. Người tải lên, người mua và chủ shop của yêu cầu có ảnh đó, admin `SUPPORT` xem được; người khác → 404. |
| POST `/orders/{orderId}/shop-orders/{shopOrderId}/returns` | Người mua | RET-01 | Header `Idempotency-Key`. `{ items: [{ orderItemId, quantity }], reason, description, images, bankAccount? }`. Đơn con chưa giao → 409 `ORDER_NOT_DELIVERED`; quá `completeBefore` → 409 `RETURN_WINDOW_CLOSED`; đã có yêu cầu → 409 `RETURN_EXISTS`; số lượng vượt số đã mua, đơn COD thiếu `bankAccount` → 400 `VALIDATION_ERROR`; ảnh không phải của người gọi → 400 `INVALID_IMAGE_KEY`. Tính tiền hoàn từng món, tạo yêu cầu `REQUESTED` (hạn `return_response_hours`), phát `return.requested`. Trả yêu cầu như GET. |
| GET `/returns` | Người mua | RET-01 | Yêu cầu của mình, mới nhất trước, lọc `status`, phân trang. |
| GET `/returns/{returnId}` | Người mua | RET-01..04 | Món trả và tiền hoàn từng món, ảnh, lời shop, khiếu nại, vận đơn trả (mã, trạng thái, các mốc, `simulated`), trạng thái hoàn tiền, các bước đã qua, hạn của bước đang chờ, nút bấm được (`canCancel`, `canDispute`, `canRetryShipment`). Của người khác → 404. |
| POST `/returns/{returnId}/cancel` | Người mua | RET-01 | Khi `REQUESTED`, hoặc `SHIPPING_BACK` mà GHN chưa lấy hàng (hủy vận đơn trả trước; GHN đã lấy → 409 `ALREADY_PICKED_UP`). → `CANCELLED`, đơn con hoàn tất. Khác → 409 `RETURN_NOT_CANCELLABLE`. |
| POST `/returns/{returnId}/dispute` | Người mua | DIS-01 | `{ statement, images? }` (lời trình bày 20–1000 ký tự, tối đa 6 ảnh). Chỉ khi `REJECTED` và còn hạn; khác → 409 `RETURN_NOT_DISPUTABLE`. → `DISPUTED`, phát `dispute.opened`. |
| POST `/returns/{returnId}/shipment/retry` | Người mua | RET-03 | Tạo lại vận đơn trả khi GHN đã từ chối (`CREATE_FAILED`); khác → 409 `SHIPMENT_NOT_RETRYABLE`. |

**Trả hàng (Kênh người bán)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/returns` | Chủ shop | RET-02 | Lọc `status`, `q` (mã yêu cầu hoặc mã đơn con), phân trang; đang chờ trả lời thì sắp hết hạn lên đầu. Kèm số yêu cầu theo từng trạng thái (cho tab). |
| GET `/shops/me/returns/{returnId}` | Chủ shop | RET-02 | Như người mua xem; tài khoản ngân hàng của người mua chỉ hiện 4 số cuối. Yêu cầu của shop khác → 404. |
| POST `/shops/me/returns/{returnId}/accept` | Chủ shop | RET-02 | `{ refundWithoutReturn }`. Chỉ khi `REQUESTED` (409 `RETURN_NOT_PENDING`). `false` → `SHIPPING_BACK`, tạo vận đơn trả; `true` → hoàn toàn bộ ngay (`REFUNDING`). |
| POST `/shops/me/returns/{returnId}/reject` | Chủ shop | RET-02 | `{ reason, images? }` (lý do bắt buộc, tối đa 1000 ký tự, tối đa 6 ảnh). Chỉ khi `REQUESTED` → `REJECTED`. |
| POST `/shops/me/returns/{returnId}/inspect` | Chủ shop | RET-03, RET-04 | `{ result: OK \| PROBLEM, restockItemIds, note?, images? }`. Chỉ khi `RECEIVED` (409 `RETURN_NOT_RECEIVED`). Nhập lại kho các dòng chọn. `OK` → hoàn toàn bộ (`REFUNDING`). `PROBLEM` (bắt buộc `note` 10–1000 ký tự và 1–6 ảnh) → `DISPUTED`, phát `dispute.opened`. |

**Trả hàng (admin)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/returns` | `SUPPORT` | RET-01..04 | Mọi yêu cầu, lọc `status`, `q`, phân trang, mới nhất trước. |
| GET `/admin/returns/{returnId}` | `SUPPORT` | RET-01..04 | Như shop xem, kèm người mua. |
| POST `/admin/returns/{returnId}/lost` | `SUPPORT` | RET-03 | `{ note }`. Chỉ khi `SHIPPING_BACK` và vận đơn trả bị GHN báo thất lạc/hư hỏng (409 `RETURN_SHIPMENT_NOT_LOST`): người mua được hoàn toàn bộ, seller không bị trừ (sàn chịu). Ghi nhật ký. |
| POST `/admin/returns/{returnId}/failed-shipment` | `SUPPORT` | RET-03 | `{ result: 'CANCEL' \| 'REFUND', note }`. Chỉ khi `SHIPPING_BACK`, vận đơn trả bị GHN từ chối (`CREATE_FAILED`) và đã quá hạn giao hàng trả (409 `RETURN_SHIPMENT_NOT_STUCK`; view có `actions.canResolveFailedShipment`). `CANCEL`: hủy yêu cầu, đơn con hoàn tất. `REFUND`: hoàn toàn bộ không cần gửi trả, seller bị trừ như khi shop chọn cách này. Ghi nhật ký. |
| GET, POST `/admin/carrier-simulator...` (bổ sung) | `SUPPORT` | RET-03 | Có cả vận đơn trả hàng (`type = RETURN`): bấm được `PICKED` (đã lấy ở nhà người mua), `DELIVERED` (đã giao về shop), `LOST`. |

**Bổ sung vào API cũ**

| Phương thức, đường dẫn | Mã | Thay đổi |
| --- | --- | --- |
| GET `/orders/{orderId}`, `/shops/me/orders/{id}`, `/admin/orders/{orderId}` | RET-01 | Mỗi đơn con có thêm `returnRequest` (`id`, `code`, `status`, `refundAmount`, `decidedRefund`) và (người mua) `canRequestReturn`: đã giao, còn hạn, chưa có yêu cầu. |
| POST `/orders/{orderId}/shop-orders/{shopOrderId}/received` | RET-01 | Có yêu cầu trả hàng đang mở → 409 `RETURN_IN_PROGRESS`. |

### payment-service (`/api/payment/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/wallet` (bổ sung) | Chủ shop | FIN-02, FIN-04 | Thêm `pendingWaitingReturn` (đang giữ vì có yêu cầu trả hàng), `withdrawMin` (số rút tối thiểu đang áp dụng) và `openWithdrawal` (yêu cầu đang xử lý, nếu có). |
| GET `/shops/me/earnings` (bổ sung) | Chủ shop | REF-02, FIN-03 | Mỗi đơn con thêm `returnRefund` (đã hoàn người mua do trả hàng), `returnDeduction` (seller bị trừ), `returnFeeReversed` (phí sàn được giảm), trạng thái mới `REFUNDED` (trả hàng hoàn toàn bộ). |
| GET `/shops/me/withdrawals` | Chủ shop | FIN-04, FIN-06 | Lịch sử yêu cầu rút, mới nhất trước: số tiền, tài khoản nhận (4 số cuối), trạng thái, lý do, mã giao dịch, lúc chi. |
| POST `/shops/me/withdrawals` | Chủ shop | FIN-04 | Header `Idempotency-Key`. `{ amount }`. Lấy tài khoản ngân hàng từ hồ sơ shop (gọi marketplace bằng vé của seller): shop không hoạt động → 409 `SHOP_NOT_ACTIVE`; marketplace lỗi → 503 `MARKETPLACE_SERVICE_UNAVAILABLE`. Dưới `withdraw_min_amount` → 400 `VALIDATION_ERROR`; đang có yêu cầu chưa xong → 409 `WITHDRAWAL_IN_PROGRESS`; vượt số khả dụng → 409 `INSUFFICIENT_BALANCE` (`details.available`). Khóa tiền bằng câu lệnh có điều kiện nên hai yêu cầu cùng lúc không khóa vượt số dư. Phát `withdrawal.requested`. |
| POST `/shops/me/withdrawals/{withdrawalId}/cancel` | Chủ shop | FIN-04 | Chỉ khi `PENDING` (chưa duyệt) → `CANCELLED`, mở khóa; phát `withdrawal.cancelled`. Khác → 409 `WITHDRAWAL_NOT_CANCELLABLE`. |
| GET `/admin/withdrawals` | `FINANCE` | FIN-06 | Lọc `status` (`PENDING`, `APPROVED`, `PAID`, `REJECTED`, `CANCELLED`, `FAILED`), `from`, `to`, phân trang; kèm tổng tiền theo bộ lọc (đối soát chi trả). |
| GET `/admin/withdrawals/{withdrawalId}` | `FINANCE` | FIN-05, FIN-06 | Yêu cầu (tài khoản nhận đầy đủ), ví hiện tại và 20 biến động ví gần nhất (nguồn tiền). |
| POST `/admin/uploads/payout-receipt` | `FINANCE` | FIN-06 | Ảnh biên lai chi trả (như biên lai hoàn tay), trả `{ key }`. |
| GET `/admin/withdrawals/{withdrawalId}/receipt` | `FINANCE` | FIN-06 | Xem ảnh biên lai. |
| POST `/admin/withdrawals/{withdrawalId}/paid` | `FINANCE` | FIN-06 | `{ transferCode, receiptKey, note? }`. Chỉ khi `APPROVED` (409 `WITHDRAWAL_NOT_APPROVED`) → `PAID`, trừ ngăn đang khóa. Admin là chủ shop → 403 `SELF_PAYOUT_FORBIDDEN`. Ghi nhật ký. |
| POST `/admin/withdrawals/{withdrawalId}/failed` | `FINANCE` | FIN-06 | `{ reason }`. Chuyển khoản không thành công: chỉ khi `APPROVED` → `FAILED`, mở khóa đúng một lần; seller gửi yêu cầu mới. Admin là chủ shop → 403. Ghi nhật ký. |
| GET `/admin/shops/{shopId}/wallet` | `FINANCE` | FIN-05, DIS-02 | Ví của một shop và 20 biến động gần nhất (trang duyệt rút xem nguồn tiền). Shop chưa có ví → 404. |
| GET `/admin/shop-orders/{shopOrderCode}/money` | `FINANCE` | DIS-02 | Tiền của một đơn con: người mua đã trả, đã hoàn, seller nhận, bị trừ do trả hàng, trạng thái tiền seller, ví của shop. |
| GET `/admin/refunds` (bổ sung) | `FINANCE` | REF-02 | Thêm lý do `RETURN`, `ADJUSTMENT`; cách hoàn `method` (`GATEWAY` qua cổng, `BANK_TRANSFER` chuyển khoản tay kèm tài khoản người mua); mã yêu cầu trả hàng. Khoản `BANK_TRANSFER` tạo ra ở `NEEDS_MANUAL`. |

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/disputes` | `SUPPORT` | DIS-01 | Tranh chấp trả hàng, lọc `status` (`PENDING` mặc định, `RESOLVED`), phân trang; quá hạn phân xử lên đầu. |
| GET `/admin/disputes/{disputeId}` | `SUPPORT` | DIS-01 | Hồ sơ trả hàng nhận qua `dispute.opened` (món, lý do, mô tả, ảnh), lời và ảnh của hai bên, số hoàn tối đa, hạn phân xử. Ảnh xem qua marketplace. |
| POST `/admin/disputes/{disputeId}/decision` | `SUPPORT` | DIS-01 | `{ decision: ACCEPT_RETURN \| REFUND \| REJECT, refundAmount?, note }` (`note` bắt buộc, tối đa 500 ký tự). `ACCEPT_RETURN` chỉ ở giai đoạn shop từ chối (người mua gửi hàng về, shop kiểm như thường); `REFUND` cần `refundAmount` từ 1 tới số hoàn tối đa (bằng = hoàn toàn bộ, nhỏ hơn = hoàn một phần; ở giai đoạn shop từ chối thì không cần gửi hàng về). Sai → 400 `VALIDATION_ERROR`. Admin là người mua hoặc chủ shop → 403 `SELF_APPROVAL_FORBIDDEN`; đã quyết → 409 `ALREADY_DECIDED`. Phát `dispute.decided`, ghi nhật ký. |
| GET `/admin/withdrawal-approvals` | `FINANCE` | FIN-05 | Lọc `status` (`PENDING` mặc định, `APPROVED`, `REJECTED`, `CANCELLED`), phân trang; chờ lâu nhất lên đầu. |
| GET `/admin/withdrawal-approvals/{approvalId}` | `FINANCE` | FIN-05 | Yêu cầu, chủ shop, tài khoản nhận (4 số cuối), ví lúc yêu cầu. Nguồn tiền chi tiết lấy ở payment-service. |
| POST `/admin/withdrawal-approvals/{approvalId}/decision` | `FINANCE` | FIN-05 | `{ decision: APPROVE \| REJECT, reason? }` (lý do bắt buộc khi từ chối). Admin là chủ shop → 403 `SELF_APPROVAL_FORBIDDEN`; đã quyết hoặc seller đã hủy → 409 `ALREADY_DECIDED`. Phát `withdrawal_approval.decided`, ghi nhật ký. |
| GET `/admin/adjustments` | `FINANCE` | DIS-02 | Đề nghị điều chỉnh, lọc `status` (`PENDING`, `APPROVED`, `REJECTED`, `EXECUTED`, `FAILED`), phân trang, mới nhất trước. |
| GET `/admin/adjustments/{adjustmentId}` | `FINANCE` | DIS-02 | Một đề nghị: đơn con, shop, người mua, số cộng/trừ ví, số hoàn thêm và tài khoản nhận, lý do, người lập, quyết định, kết quả thực thi (`executionNote`, `executedAt`). Không có → 404 `NOT_FOUND`. |
| POST `/admin/adjustments` | `FINANCE` | DIS-02 | Header `Idempotency-Key`. `{ shopOrderCode, sellerChange, buyerRefund, bankAccount?, reason }` (`sellerChange` dương = cộng, âm = trừ ngăn khả dụng; `buyerRefund` ≥ 0; lý do bắt buộc, tối đa 500 ký tự). Tra đơn con trong dữ liệu đơn đã nhận (không có → 404 `SHOP_ORDER_NOT_FOUND`). Cả hai số bằng 0, hoàn thêm mà thiếu tài khoản ngân hàng → 400 `VALIDATION_ERROR`. Người lập là người mua hoặc chủ shop → 403 `SELF_APPROVAL_FORBIDDEN`. Tạo đề nghị `PENDING`, ghi nhật ký. |
| POST `/admin/adjustments/{adjustmentId}/decision` | `FINANCE` | DIS-02 | `{ decision: APPROVE \| REJECT, reason? }` (lý do bắt buộc khi từ chối). Người duyệt phải khác người lập (403 `SAME_ADMIN_FORBIDDEN`), không phải người mua hay chủ shop (403 `SELF_APPROVAL_FORBIDDEN`); đã quyết → 409 `ALREADY_DECIDED`. Duyệt → `APPROVED`, phát `adjustment.approved`; payment-service thực thi rồi báo `adjustment.executed` → `EXECUTED` hoặc `FAILED` kèm lý do. Ghi nhật ký. |

### Luồng P5 dùng các API trên

1. Đơn con đã giao (P4). Người mua mở đơn, bấm **Trả hàng/Hoàn tiền**, chọn món và số lượng, lý do, mô tả, tải ảnh → marketplace tạo yêu cầu "Chờ shop trả lời", phát `return.requested` → payment-service giữ tiền đơn đó.
2. Seller **chấp nhận** → hệ thống tạo vận đơn trả (MÔ PHỎNG). Admin `SUPPORT` gọi API `/admin/carrier-simulator` (web đã bỏ trang bấm tay) với mốc "Đã lấy hàng" rồi "Đã giao" → yêu cầu "Shop đang kiểm hàng".
3. Seller **kiểm hàng đúng**, chọn dòng nhập lại kho → yêu cầu "Đang hoàn tiền", đơn con hoàn tất, phát `return.resolved` → payment-service hoàn phần tiền món trả qua VNPay (hoặc chờ hoàn tay với đơn COD), trừ tiền seller tương ứng, phí sàn tính lại, chuyển phần còn lại sang khả dụng → `refund.updated` → yêu cầu "Đã hoàn tiền".
4. Nhánh tranh chấp: seller **từ chối** → người mua **khiếu nại** → admin `SUPPORT` mở **Tranh chấp**, xem lời và ảnh hai bên, quyết (chấp nhận trả hàng / hoàn toàn bộ / hoàn một phần / không hoàn) → marketplace áp quyết định.
5. Seller có tiền khả dụng, bấm **Rút tiền** → tiền chuyển sang "đang khóa". Admin `FINANCE` (không phải chủ shop) **duyệt** ở trang Rút tiền → chuyển khoản ngoài hệ thống, nhập mã giao dịch + biên lai → "Đã chi", ngăn đang khóa giảm.
6. Ngoại lệ: admin `FINANCE` lập **điều chỉnh** cho một đơn con đã hoàn tất (trừ ví seller, hoàn thêm cho người mua) → admin `FINANCE` khác duyệt → payment-service thực thi nếu đủ số dư.

## 7. Danh sách API P6

P6 (trải nghiệm và hoàn thiện): ENG-01..03, MSG-01, MSG-02, MOD-01, RPT-01, RPT-02, SRC-01 (phần P6). Mục tiêu: buyer/seller/admin dùng được trọn vòng đời. Quyết định của vòng này: `docs/phan-tich/13-quyet-dinh-p6.md` (sao shop = trung bình sao sản phẩm; đánh giá sau khi đơn con hoàn tất, trong 30 ngày, sửa 1 lần; báo cáo vi phạm sản phẩm và shop; thông báo trong app và email; người mua mở chat, admin không đọc chat; báo cáo có biểu đồ; lọc theo sao và sắp xếp theo đánh giá).

### Quy tắc chung của P6

- **Sao trung bình** = `ratingTotal / ratingCount`, làm tròn 1 chữ số, trả dưới tên `ratingAvg` (`null` khi chưa có đánh giá). Database chỉ lưu số nguyên (`rating_count`, `rating_total` ở `products` và `shops`), cập nhật bằng câu lệnh cộng/trừ trong cùng giao dịch với đánh giá.
- **Được đánh giá** một dòng hàng khi: là người mua của đơn, đơn con `COMPLETED`, chưa quá `review_days` (30) ngày từ `completedAt`, còn món chưa trả (`quantity > returnedQuantity`), dòng chưa có đánh giá. Sửa được 1 lần, trong cùng hạn đó.
- **Ảnh**: ảnh đánh giá ở bucket công khai (`review-images/<userId>/`, ai cũng xem); ảnh chat (`chat-images/<conversationId>/`) và ảnh báo cáo vi phạm (`report-images/<userId>/`) ở bucket riêng tư, chỉ xem qua API có kiểm quyền. Mọi ảnh JPG/PNG/WebP nhận theo nội dung file, tối đa 5 MB.
- **Thông báo** (MSG-02): marketplace tạo trong cùng giao dịch với thay đổi nghiệp vụ, hoặc khi nhận sự kiện của service khác; bảng loại và người nhận ở `13-quyet-dinh-p6.md` mục 3. Sự kiện nhận trùng không tạo thông báo trùng (inbox). Loại quan trọng thì user-service gửi thêm email (nhận `notification.created`).
- **Realtime** (Socket.IO): web kết nối `path: /api/market/v1/socket.io`, gửi access token trong `auth.token`; vé sai hoặc hết hạn thì bị ngắt (web lấy vé mới rồi nối lại). Mỗi người vào phòng riêng. Server gửi: `notification:new` (`{ notification, unreadCount }`), `chat:message` (`{ conversationId, message }`), `chat:read` (`{ conversationId, role }`). Web không gửi gì qua socket: mọi thao tác đi bằng REST.
- **Sản phẩm bị gỡ** (`REMOVED`): như sản phẩm ẩn với người mua (404 ở trang sản phẩm, dòng giỏ "Không còn bán"); seller thấy lý do, sửa được nội dung nhưng đổi trạng thái → 409 `PRODUCT_REMOVED`.
- **Báo cáo (RPT)**: `from`, `to` dạng `YYYY-MM-DD` theo giờ Việt Nam, gồm cả hai ngày; trống thì 30 ngày gần nhất; dài quá 366 ngày hoặc `from > to` → 400 `INVALID_RANGE`. Định nghĩa từng con số ở `13-quyet-dinh-p6.md` mục 4.

### marketplace-service (`/api/market/v1`)

**Đánh giá**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/uploads/review-image` | Đã đăng nhập | ENG-01 | Như ảnh sản phẩm (tối đa `REVIEW_IMAGE_MAX_MB`), lưu `review-images/<userId>/...`, trả `{ url }`. Khi gửi đánh giá, ảnh phải nằm trong thư mục của chính người đó (400 `INVALID_IMAGE_URL`). |
| GET `/me/reviews` | Người mua | ENG-01 | `state` = `PENDING` (dòng hàng đang được đánh giá: tên, ảnh, phân loại, mã đơn, hạn đánh giá) hoặc `DONE` (đánh giá của mình, kèm `canEdit`, `editBefore`, câu trả lời của shop), phân trang, mới nhất trước. |
| POST `/me/reviews` | Người mua | ENG-01 | `{ orderItemId, rating (1–5), content (0–1000), images (0–5 đường dẫn) }`. Dòng hàng của người khác → 404; đơn chưa hoàn tất hoặc đã trả hết → 409 `REVIEW_NOT_ALLOWED`; quá hạn → 409 `REVIEW_WINDOW_CLOSED`; đã đánh giá → 409 `ALREADY_REVIEWED`. Cộng sao vào sản phẩm và shop, báo chủ shop (`SHOP_REVIEW_NEW`). |
| PUT `/me/reviews/{reviewId}` | Người mua | ENG-01 | Gửi lại `rating`, `content`, `images`. Đã sửa rồi → 409 `REVIEW_EDIT_USED`; quá hạn → 409 `REVIEW_WINDOW_CLOSED`. Sao của sản phẩm và shop đổi theo chênh lệch. |
| GET `/products/{productId}/reviews` | Mọi người | ENG-01 | Lọc `rating` (1–5), `withImages=true`, phân trang, mới nhất trước. Kèm `summary`: `ratingAvg`, `ratingCount`, số đánh giá từng mức sao, số có ảnh. Tên người mua đã che bớt. Sản phẩm không đang bán → 404. |
| GET `/shops/{shopId}/reviews` | Mọi người | ENG-01 | Như trên cho mọi sản phẩm của shop (shop đang hoạt động hoặc bị đình chỉ; chưa duyệt → 404), mỗi đánh giá kèm tên và mã sản phẩm. |
| GET `/shops/me/reviews` | Chủ shop | ENG-02 | Lọc `rating`, `replied` (`true`/`false`), phân trang, mới nhất trước; kèm tên sản phẩm, mã đơn con. Kèm `summary` như trên thêm `unreplied` (số chưa trả lời). Tên người mua cũng che bớt. Chưa có shop → 409 `SHOP_NOT_ACTIVE`. |
| PUT `/shops/me/reviews/{reviewId}/reply` | Chủ shop | ENG-02 | `{ content }` (1–1000). Lần đầu là trả lời, sau đó là sửa câu trả lời. Đánh giá của shop khác → 404. Không sửa được nội dung của người mua. |

**Theo dõi shop, thả tim sản phẩm**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| PUT, DELETE `/shops/{shopId}/follow` | Đã đăng nhập | ENG-03 | Theo dõi / bỏ theo dõi, làm lại không lỗi (không tạo dòng trùng). Shop chưa duyệt → 404; shop của mình → 409 `OWN_SHOP`. Trả `{ following, followerCount }`. |
| GET `/me/followed-shops` | Đã đăng nhập | ENG-03 | Shop đang theo dõi (tên, logo, sao, số sản phẩm, đang bị đình chỉ hay không), phân trang, mới theo dõi trước. |
| PUT, DELETE `/products/{productId}/like` | Đã đăng nhập | ENG-03 | Thả tim / bỏ tim, làm lại không lỗi. Thả tim chỉ với hàng đang bán (404); bỏ tim luôn được. Trả `{ liked, likeCount }`. |
| GET `/me/liked-products` | Đã đăng nhập | ENG-03 | Sản phẩm đã thả tim dạng thẻ như `GET /products`, kèm `available` (false = không còn bán), phân trang, mới thả tim trước. |
| GET `/products/{productId}`, GET `/shops/{shopId}` | Mọi người | ENG-01, ENG-03 | Thêm `ratingAvg`, `ratingCount`; sản phẩm thêm `likeCount`, `liked`; shop thêm `followerCount`, `following` (`false` khi chưa đăng nhập). |
| GET `/shops/me` | Chủ shop | ENG-03 | Thêm `followerCount`, `ratingAvg`, `ratingCount` trong `shop`. Seller chỉ thấy số người theo dõi, không thấy danh sách. |

**Tìm kiếm (bổ sung P6)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/products` | Mọi người | SRC-01 | Thêm `minRating` (1–5: sao trung bình ≥ số này) và `sort=rating`. Mỗi thẻ thêm `ratingAvg`, `ratingCount`. Phân trang ổn định (khóa phụ là mã sản phẩm). |

**Chat** (người mua mở, shop trả lời)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/conversations` | Đã đăng nhập | MSG-01 | `{ shopId }`. Mở cuộc trò chuyện với shop (đã có thì trả lại cuộc cũ). Shop chưa duyệt → 404; shop của mình → 409 `OWN_SHOP`. Trả 200 kèm cuộc trò chuyện. |
| GET `/conversations` | Đã đăng nhập | MSG-01 | `role` = `BUYER` (các shop mình đã chat) hoặc `SHOP` (người mua đã chat với shop mình; chưa có shop → danh sách rỗng). Mỗi dòng: bên kia (tên, logo shop), tin cuối, lúc nào, số tin chưa đọc của mình; tin mới nhất trước, phân trang. |
| GET `/conversations/unread-count` | Đã đăng nhập | MSG-01 | `{ buyer, shop }` = tổng tin chưa đọc ở vai người mua và vai shop. |
| GET `/conversations/{conversationId}` | Hai bên | MSG-01 | Thông tin cuộc trò chuyện, vai của người gọi. Người khác → 404. |
| GET `/conversations/{conversationId}/messages` | Hai bên | MSG-01 | `before` (mã tin), `limit` (tối đa 50, mặc định 30): các tin cũ hơn `before`, trả `{ items, hasMore }`, `items` theo thứ tự thời gian (cũ trước). `before` không thuộc cuộc này → 404. |
| POST `/conversations/{conversationId}/messages` | Hai bên | MSG-01 | `{ clientKey, type: TEXT \| IMAGE \| PRODUCT \| ORDER, text?, imageKey?, productId?, shopOrderId? }`. TEXT 1–1000 ký tự; IMAGE là khóa đã tải lên cho cuộc này; PRODUCT là hàng đang bán của sàn; ORDER là đơn con của chính người mua ở shop này. Sai → 400 `INVALID_MESSAGE` hoặc 404. Gửi lại cùng `clientKey` → trả tin cũ (người kia dùng trùng mã → 409 `IDEMPOTENCY_KEY_REUSED`). Tăng số chưa đọc của bên kia, đẩy `chat:message` cho cả hai, tạo thông báo `CHAT_MESSAGE` nếu bên kia đang không có tin chưa đọc. |
| POST `/conversations/{conversationId}/read` | Hai bên | MSG-01 | Đánh dấu đã đọc hết ở vai của mình (kèm thông báo `CHAT_MESSAGE` của cuộc này), đẩy `chat:read`, trả lại cuộc trò chuyện. |
| POST `/uploads/chat-image` | Hai bên | MSG-01 | Query `conversationId`. Tối đa `CHAT_IMAGE_MAX_MB`, lưu bucket riêng tư, trả `{ key }`. |
| GET `/chat-images/{conversationId}/{file}` | Hai bên | MSG-01 | Xem ảnh chat. Người khác → 404. |

**Thông báo**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/me/notifications` | Đã đăng nhập | MSG-02 | Lọc `unread=true`, `area=BUYER\|SELLER\|AFFILIATE` (khu, tài liệu 28), phân trang, mới nhất trước: loại, khu, tiêu đề, nội dung, đường dẫn, đã đọc chưa, lúc nào. |
| GET `/me/notifications/unread-count` | Đã đăng nhập | MSG-02 | `{ count }` cho chuông trên header; `area` chỉ đếm của khu đó. |
| POST `/me/notifications/{notificationId}/read` | Đã đăng nhập | MSG-02 | Đánh dấu đã đọc, trả `{ count }` = số còn chưa đọc của khu chứa thông báo. Của người khác → 404. |
| POST `/me/notifications/read-all` | Đã đăng nhập | MSG-02 | Đánh dấu đọc hết (`?area=`: chỉ của khu đó), trả `{ count: 0 }`. |

**Báo cáo vi phạm (phần marketplace)**

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/uploads/report-image` | Đã đăng nhập | MOD-01 | Tối đa `REPORT_IMAGE_MAX_MB`, lưu bucket riêng tư `report-images/<userId>/...`, trả `{ key }` để gửi kèm báo cáo ở approval-service. |
| GET `/report-images/{ownerId}/{file}` | Người báo cáo, `MODERATION` | MOD-01 | Xem ảnh bằng chứng. Người khác → 404. |

**Báo cáo vận hành** (RPT-01)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/reports/operations` | Chủ shop | RPT-01 | `from`, `to`. `summary` (số đơn, giá trị đặt hàng, đơn hoàn tất, doanh số, tỉ lệ hủy, tỉ lệ trả hàng theo phần nghìn), `daily` (từng ngày: số đơn, giá trị đặt hàng), `topProducts` (10 sản phẩm), `vouchers` (từng mã voucher shop: số đơn, tổng giảm, giá trị đặt hàng). |
| GET `/admin/reports/operations` | `SYSTEM`, `FINANCE` | RPT-01 | Như trên cho cả sàn, thêm `shopCount`, `topShops` (10 shop), `vouchers` gồm cả voucher sàn. |

### payment-service (`/api/payment/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/shops/me/reports/finance` | Chủ shop | RPT-02 | `from`, `to`. Giá trị đơn, khoản hoàn, phí sàn, tiền seller nhận, tiền chuyển sang khả dụng, đã rút trong khoảng; số dư 3 ngăn hiện tại; `daily` (tiền seller nhận, khoản hoàn theo ngày). Chưa có ví → mọi số bằng 0. |
| GET `/admin/reports/finance` | `FINANCE` | RPT-02 | Giá trị đơn, tiền thực thu (VNPay + COD đã đối soát), khoản hoàn, trợ giá voucher sàn, phí sàn, phải trả seller (số dư hiện tại), đã chi cho seller; `daily` (tiền thực thu, khoản hoàn, phí sàn theo ngày). |

Rút tiền (P5) phát thêm `withdrawal.updated` mỗi khi yêu cầu được duyệt, bị từ chối, đã chi hoặc chuyển lỗi, để marketplace báo cho chủ shop.

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| POST `/reports` | Đã đăng nhập | MOD-01 | Header `Idempotency-Key`. `{ targetType: PRODUCT \| SHOP, targetId, reason: mã trong danh sách `REPORT` admin đặt (ADM-07, mục 18), note (10–1000), images (0–5 khóa ảnh của chính mình, sai → 400 `INVALID_IMAGE_KEY`) }`. Sản phẩm: approval gọi `GET /products/{id}` công khai của marketplace lấy tên, ảnh, shop (không đang bán → 404); shop: lấy từ hồ sơ shop đã duyệt (chưa duyệt → 404). Đối tượng của chính mình → 409 `OWN_TARGET`; đang có báo cáo chờ cho cùng đối tượng → 409 `ALREADY_REPORTED`. Tạo báo cáo `PENDING`. |
| GET `/me/reports` | Đã đăng nhập | MOD-01 | Báo cáo của mình: đối tượng, lý do, trạng thái (`PENDING`, `RESOLVED`, `DISMISSED`), ghi chú của admin khi đã xử lý, phân trang, mới nhất trước. |
| GET `/admin/reports` | `MODERATION` | MOD-01 | Lọc `status` (mặc định `PENDING`), `targetType`, phân trang; chờ lâu nhất lên đầu với `PENDING`, mới xử lý lên đầu với trạng thái khác. Mỗi dòng có số báo cáo đang chờ của cùng đối tượng. |
| GET `/admin/reports/{reportId}` | `MODERATION` | MOD-01 | Báo cáo (lý do, mô tả, ảnh: xem qua marketplace), các báo cáo khác của cùng đối tượng, lịch sử xử lý của đối tượng (gỡ/khôi phục sản phẩm, đình chỉ/khôi phục shop), trạng thái hiện tại (`removed` / `suspended`). |
| POST `/admin/reports/{reportId}/resolve` | `MODERATION` | MOD-01 | `{ decision: REMOVE_PRODUCT \| SUSPEND_SHOP \| DISMISS, reason (5–500) }`. `REMOVE_PRODUCT` chỉ với báo cáo sản phẩm (400 `VALIDATION_ERROR`). Admin là chủ shop → 403 `SELF_MODERATION_FORBIDDEN`; báo cáo đã xử lý → 409 `REPORT_ALREADY_HANDLED`. Khóa theo đối tượng; mọi báo cáo đang chờ của cùng đối tượng cùng chuyển `RESOLVED` (có biện pháp) hoặc `DISMISSED`. Gỡ sản phẩm → thêm dòng quyết định `REMOVE`, phát `product_moderation.decided`; đình chỉ shop → như POST `/admin/shops/{shopId}/suspend` (phát `shop_suspension.decided`). Đối tượng đã bị gỡ/đình chỉ thì chỉ đánh dấu báo cáo. Ghi nhật ký. |
| GET `/admin/products/{productId}/violations` | `MODERATION` | MOD-01 | Lịch sử gỡ/khôi phục của sản phẩm và `removed` hiện tại. |
| POST `/admin/products/{productId}/restore` | `MODERATION` | MOD-01 | `{ reason }`. Sản phẩm không bị gỡ → 409 `NOT_REMOVED`; admin là chủ shop → 403. Thêm dòng `RESTORE`, phát `product_moderation.decided` (marketplace đưa sản phẩm về ẩn). Ghi nhật ký. |

### user-service

Không có API mới. Nhận `notification.created`: khi `email = true` và tài khoản còn hoạt động thì gửi email (tiêu đề, nội dung, nút mở đường dẫn trên web) qua hộp thư đã cấu hình (Mailpit khi dev).

### Luồng P6 dùng các API trên

1. Đơn con hoàn tất (P4) → người mua nhận thông báo "Đơn đã hoàn tất, hãy đánh giá", mở **Đánh giá của tôi** → chấm sao, viết nội dung, tải ảnh → sao sản phẩm và shop cập nhật; seller nhận thông báo, vào **Đánh giá** trả lời.
2. Người mua mở trang sản phẩm: thấy sao trung bình, lọc đánh giá theo sao/có ảnh, thả tim; mở trang shop: theo dõi shop, bấm **Chat** → gửi chữ, ảnh, thẻ sản phẩm, thẻ đơn → seller thấy tin ngay ở **Kênh người bán › Tin nhắn** và trả lời.
3. Mọi bước của đơn, tiền, trả hàng, rút tiền tạo thông báo (chuông có số chưa đọc, hiện ngay); việc quan trọng có thêm email (Mailpit).
4. Người mua **báo cáo** sản phẩm/shop kèm ảnh → admin `MODERATION` mở **Báo cáo vi phạm**, xem bằng chứng, **gỡ sản phẩm** (hoặc đình chỉ shop, hoặc bác) → sản phẩm biến mất khỏi sàn, seller nhận thông báo kèm lý do; admin **khôi phục** thì sản phẩm về ẩn.
5. Seller mở **Báo cáo** (vận hành + tài chính); admin `FINANCE`/`SYSTEM` mở **Báo cáo** của sàn, chọn khoảng ngày, xem biểu đồ.
6. Tìm kiếm: lọc "từ 4 sao", sắp xếp "Đánh giá cao".

## 8. Tài liệu API tự sinh (Swagger)

Mỗi service đã cài `@nestjs/swagger`. Chạy service rồi mở:

| Service | Giao diện tài liệu | File OpenAPI (cho công cụ khác) |
| --- | --- | --- |
| user-service | http://localhost:3001/api/user/v1/docs | `/api/user/v1/docs-json` |
| marketplace-service | http://localhost:3002/api/market/v1/docs | `/api/market/v1/docs-json` |
| payment-service | http://localhost:3003/api/payment/v1/docs | `/api/payment/v1/docs-json` |
| approval-service | http://localhost:3004/api/approval/v1/docs | `/api/approval/v1/docs-json` |

Để tài liệu đủ cho người làm frontend:

- Dữ liệu vào và ra viết bằng **class DTO** (không dùng `any` hay object trơn). Trường vào kiểm bằng `class-validator` (`@IsEmail()`, `@MinLength(8)`...). Plugin Swagger trong `nest-cli.json` tự đọc kiểu và chú thích `/** ... */` của từng trường, nên viết chú thích tiếng Việt cho trường nào không tự giải thích.
- Mỗi controller có `@ApiTags(...)`; API cần đăng nhập có `@ApiBearerAuth()`.
- Mỗi mã lỗi riêng của API (ví dụ `EMAIL_TAKEN`) ghi bằng `@ApiResponse({ status: 409, description: 'EMAIL_TAKEN: ...' })`.
- Frontend chờ API của phase có trên Swagger rồi mới nối thật; trong lúc chờ, dựng giao diện với dữ liệu giả theo bảng ở mục 2–5.

## 9. Danh sách API P7

P7 (cộng tác viên bán hàng, mở rộng sau 6 phase): AFF-01..06. Quyết định: `docs/phan-tich/14-quyet-dinh-p7-affiliate.md` (link tiếp thị một cấp, shop trả hoa hồng theo % từng sản phẩm, CTV bấm gần nhất trong 7 ngày, tính trên tiền hàng sau voucher shop, ví 3 ngăn dùng chung cho shop và CTV, admin duyệt CTV).

### Quy tắc chung của P7

- **Tỉ lệ hoa hồng** theo phần vạn (500 = 5%), trong khoảng `affiliate_rate_min_percent_x100`–`affiliate_rate_max_percent_x100` (bảng `settings` của marketplace, mặc định 100–3000). Chụp vào dòng hàng lúc đặt.
- **Hoa hồng dòng** = ⌊(thành tiền − phần voucher shop của dòng) × tỉ lệ⌋; phần voucher shop chia như P5 khi trả hàng. Seller nhận = tiền hàng − voucher shop − phí sàn − hoa hồng.
- **Lượt bấm** hết hạn sau `affiliate_click_days` (7). Đơn con gắn CTV có lượt bấm mới nhất còn hạn của shop đó (trình duyệt gửi kèm, hoặc gắn với tài khoản người mua), CTV phải `ACTIVE`, không phải người mua, không phải chủ shop.
- **Tiền CTV** đi cùng nhịp và cùng giao dịch với tiền seller của đơn con (bảng ở `14-quyet-dinh-p7-affiliate.md` mục 2 số 14).
- CTV **không thấy** tên, số điện thoại, địa chỉ người mua.

Quy ước như các phase trước: cần đăng nhập trừ chỗ ghi "công khai"; gửi tạo mới có header `Idempotency-Key`; admin có bộ quyền ghi rõ; thao tác admin ghi nhật ký.

### marketplace-service (`/api/market/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/affiliates/me` | Người dùng | AFF-01 | `{ status, affiliate }`: `status` = `NONE` (chưa đăng ký), `PENDING`, `REJECTED`, `ACTIVE`, `SUSPENDED`; `affiliate` có lý do từ chối/khóa, mã CTV và đủ số tài khoản (chỉ chủ hồ sơ và payment-service đọc). |
| POST `/affiliates/me/application` | Người dùng | AFF-01 | `Idempotency-Key`. Nộp lần đầu hoặc nộp lại khi `REJECTED`. Đang `PENDING`/`ACTIVE`/`SUSPENDED` → 409 `AFFILIATE_APPLICATION_NOT_ALLOWED`. Phát `affiliate_application.submitted`. |
| PATCH `/affiliates/me/bank-account` | CTV | AFF-05 | Đổi tài khoản nhận. Đang có yêu cầu rút chưa xong → 409 `WITHDRAWAL_IN_PROGRESS` (hỏi payment-service). |
| GET `/affiliate-products` | CTV | AFF-03 | Sản phẩm đang bán có bật hoa hồng, lọc `categoryId` (cấp 1 gồm con), `q`, `sort` (`rate` mặc định, `best_selling`, `newest`); bỏ sản phẩm của shop mình; kèm `commissionFrom` (hoa hồng ở giá thấp nhất). CTV không `ACTIVE` → 409 `AFFILIATE_NOT_ACTIVE`. |
| POST `/affiliate-clicks` | Công khai | AFF-03 | `{ code, productId? , shopId? }`. Mã sai/CTV không hoạt động/sản phẩm không có → 404 `AFFILIATE_LINK_INVALID` (web bỏ qua, không báo lỗi cho người mua). Có vé đăng nhập thì gắn `user_id`. Trả `{ clickId, shopId, expiresAt }`. |
| POST `/orders` (bổ sung) | Người mua | AFF-04 | Thêm `affiliateClickIds` (tối đa 20). Gắn CTV theo `14-quyet-dinh-p7-affiliate.md` mục 2 số 10–11, cùng transaction tạo đơn; đơn con không có món nào bật hoa hồng thì không gắn. Mã lượt bấm sai hoặc hết hạn thì bỏ qua, không báo lỗi. |
| GET `/products/{productId}` (bổ sung) | Công khai | AFF-03 | Thêm `commissionRate` (web chỉ hiện nút "Lấy link" cho CTV). |
| GET `/affiliates/me/stats` | CTV | AFF-06 | `from`, `to` (giờ Việt Nam, tối đa 366 ngày): lượt bấm, số đơn, hoa hồng dự kiến, theo ngày; 10 sản phẩm mang về nhiều hoa hồng nhất. |
| GET `/affiliates/me/orders` | CTV | AFF-06 | Đơn con gắn với mình, phân trang: mã đơn con, sản phẩm, trạng thái, hoa hồng (không có thông tin người mua). |
| GET `/shops/me/affiliate-settings` | Chủ shop | AFF-02 | `{ min, max }`: khoảng % hoa hồng sàn cho phép (phần vạn). |
| PUT `/shops/me/product-commissions` | Chủ shop | AFF-02 | `{ productIds (1–100), rate }`, `rate` trong khoảng cấu hình hoặc `null` để tắt. Sai khoảng → 400 `VALIDATION_ERROR` (`details.min`, `details.max`); có sản phẩm không thuộc shop → 404. Trả `{ updated }`. |
| GET `/shops/me/products` (bổ sung) | Chủ shop | AFF-02 | Mỗi sản phẩm thêm `commissionRate`. |
| GET `/shops/me/orders`, `/shops/me/orders/{id}` (bổ sung) | Chủ shop | AFF-06 | Thêm `affiliate`: `{ name, commission, lines }` hoặc `null`. |
| GET `/shops/me/affiliate-orders` | Chủ shop | AFF-06 | Đơn con qua CTV, mới nhất trước: tên CTV, tiền hàng, hoa hồng, trạng thái. |
| GET `/admin/affiliates` | `MODERATION` | AFF-01 | Danh sách CTV, lọc trạng thái, tìm tên/mã, phân trang; kèm số đơn và tổng hoa hồng. |

### payment-service (`/api/payment/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/affiliates/me/wallet` | CTV | AFF-05 | Ví 3 ngăn của CTV, `withdrawMin`, `openWithdrawal`. Chưa có hoa hồng nào → trả ví số 0. |
| GET `/affiliates/me/commissions` | CTV | AFF-05 | Hoa hồng từng đơn con: dự kiến, đã trừ do trả hàng, trạng thái tiền. |
| GET, POST `/affiliates/me/withdrawals`, POST `.../{id}/cancel` | CTV | AFF-05 | Như rút tiền của shop (P5). Lấy tài khoản nhận từ hồ sơ CTV (gọi marketplace bằng vé của CTV); CTV không hoạt động → 409 `AFFILIATE_NOT_ACTIVE`. |
| GET `/shops/me/earnings` (bổ sung) | Chủ shop | AFF-04 | Mỗi đơn con thêm `commission`, `returnCommissionReversed`. |
| GET `/admin/withdrawals` (bổ sung) | `FINANCE` | AFF-05 | Lọc thêm `ownerType` (`SHOP`, `AFFILIATE`). Mọi API rút tiền trả `walletId`, `ownerType`, `displayName` (tên shop hoặc tên CTV) thay cho `shopId`, `shopName`. |
| GET `/shops/me/wallet`, `/affiliates/me/wallet` | Chủ ví | AFF-05 | Thêm `walletId`, `affiliateId`. |
| GET `/admin/reports/finance`, `/shops/me/reports/finance` (bổ sung) | `FINANCE`, chủ shop | AFF-06 | Admin thêm `affiliateCommission`, `payableToAffiliates`, `paidToAffiliates` (`payableToSellers`, `paidToSellers` chỉ còn tính ví shop); seller thêm `affiliateCommission`. |
| GET `/admin/affiliates/{affiliateId}/wallet` | `FINANCE` | AFF-05 | Ví CTV và 20 biến động gần nhất (xem nguồn tiền khi duyệt rút). |

### approval-service (`/api/approval/v1`)

| Phương thức, đường dẫn | Ai gọi | Mã | Quy tắc chính |
| --- | --- | --- | --- |
| GET `/admin/affiliate-approvals` | `MODERATION` | AFF-01 | Lọc `status` (`PENDING` mặc định), `type`, phân trang; chờ lâu nhất lên đầu. |
| GET `/admin/affiliate-approvals/{id}` | `MODERATION` | AFF-01 | Hồ sơ, các lần nộp trước, lý do từ chối cũ. |
| POST `/admin/affiliate-approvals/{id}/decision` | `MODERATION` | AFF-01 | `{ decision: APPROVE \| REJECT, reason? }` (lý do bắt buộc khi từ chối). Admin là chính CTV → 403 `SELF_APPROVAL_FORBIDDEN`; đã quyết → 409 `ALREADY_DECIDED`. Phát `affiliate.decided`. |
| POST `/admin/affiliates/{affiliateId}/suspension` | `MODERATION` | AFF-01 | `{ action: SUSPEND \| RESTORE, reason }`. Lưu quyết định rồi phát `affiliate.decided`; marketplace kiểm trạng thái hiện tại khi áp. |
| `/admin/withdrawal-approvals` (bổ sung) | `FINANCE` | AFF-05 | Hiện thêm loại chủ ví và tên CTV; lọc `ownerType` (`SHOP`, `AFFILIATE`, bỏ trống = cả hai); quy tắc chặn tự duyệt áp cho cả CTV. |

### Luồng P7 dùng các API trên

1. Người dùng mở **Tài khoản › Cộng tác viên**, nộp hồ sơ → admin `MODERATION` mở **Duyệt cộng tác viên**, duyệt → người dùng nhận thông báo, có mã CTV, vào khu **Cộng tác viên**.
2. Chủ shop mở **Kênh người bán › Tiếp thị liên kết**, chọn sản phẩm, đặt % hoa hồng.
3. CTV mở **Sản phẩm có hoa hồng** (hoặc nút "Lấy link" ở trang sản phẩm/shop), sao chép link, chia sẻ.
4. Người mua mở link (`?aff=`) → web ghi lượt bấm → đặt hàng như thường → đơn gắn CTV; CTV nhận thông báo, thấy đơn ở **Đơn qua link của tôi**; shop thấy nhãn "Qua CTV" và hoa hồng trong chi tiết đơn.
5. Đơn có tiền → hoa hồng vào ngăn đang giữ; đơn hoàn tất và tiền đã về sàn → khả dụng → CTV **Ví và rút tiền** → admin `FINANCE` duyệt và chi như rút tiền của shop.
6. Admin `MODERATION` khóa CTV vi phạm ở **Cộng tác viên** → link ngừng tính đơn mới, CTV không rút được tiền.

## 10. Flash Sale và voucher Free Ship (sau P7)

Quyết định và luật ở `docs/phan-tich/16-quyet-dinh-flash-sale-free-ship.md`.

### Flash Sale (FLS-01..03), marketplace-service (`/api/market/v1`)

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET `/flash-sales/slots` | Mọi người | FLS-03 | Khung đang chạy và các khung bắt đầu trong `FLASH_SALE_DAYS_AHEAD` ngày tới: `startAt`, `endAt`, `running`, `productCount` (sản phẩm còn bán được). Khung giờ cố định theo `FLASH_SALE_HOURS` (giờ Việt Nam), nối liền nhau. |
| GET `/flash-sales` | Mọi người | FLS-03 | `startAt` (bỏ trống = khung đang chạy; không phải giờ bắt đầu của khung nào → 400), phân trang. Thẻ sản phẩm kèm `flashSale: { flashPrice, originalPrice, quantity, sold }` (giá Flash thấp nhất và giá gạch ngang của chính phân loại đó, tổng suất, đã bán). Giảm nhiều trước, hết suất xếp cuối. Chỉ sản phẩm, shop đang bán và phân loại còn bán. |
| GET `/shops/me/flash-sales/slots` | Chủ shop | FLS-01 | `rules: { minDiscountPercent, perUserLimit }` (bảng settings) và các khung như trên, thêm `myProductCount`, `locked` (đã bắt đầu). |
| GET `/shops/me/flash-sales?startAt=` | Chủ shop | FLS-01 | Sản phẩm shop đã đăng ký trong khung: từng phân loại có giá bán, số còn bán được, giá Flash, số suất, đã bán. |
| PUT `/shops/me/flash-sales` | Chủ shop `ACTIVE` | FLS-01 | `{ startAt, productId, variants: [{ variantId, flashPrice, quantity }] }`: đăng ký hoặc sửa; phân loại đã đăng ký mà không gửi lên thì bỏ. Luật: khung chưa bắt đầu (409 `FLASH_SALE_STARTED`) và trong số ngày được đăng ký trước; sản phẩm của shop đang bán (khác shop → 404); giá Flash ≤ giá bán × (100 − `flash_sale_min_discount_percent`)% và ≥ `PRICE_MIN`; số suất ≤ số còn bán được. Sai → 400 chỉ rõ ô (`variants.0.flashPrice`). Shop bị đình chỉ → 409 `SHOP_NOT_ACTIVE`. Trả lại danh sách của shop trong khung. |
| DELETE `/shops/me/flash-sales/{productId}?startAt=` | Chủ shop | FLS-01 | Bỏ cả sản phẩm khỏi khung chưa bắt đầu. |
| GET `/products/{id}` (bổ sung) | Mọi người | FLS-03 | Thêm `flashSale`: khung đang chạy hoặc sắp tới gần nhất của sản phẩm `{ startAt, endAt, running, perUserLimit, variants: [{ variantId, flashPrice, quantity, remaining }] }`; null khi không có. |
| GET `/products`, `/me/liked-products` (bổ sung) | | FLS-03 | Thẻ thêm `flash: { price, endAt }` khi có phân loại đang trong khung và còn suất; lọc, sắp xếp theo giá vẫn dùng giá thường. |
| GET `/cart`, POST `/checkout/preview` (bổ sung) | Người mua | FLS-02 | Mỗi dòng thêm `flash: { itemId, endAt, flashPrice, note }` khi phân loại đang Flash Sale: `itemId` có giá trị = dòng tính giá Flash; trống = tính giá thường, `note` ghi lý do (vượt suất còn lại hoặc vượt `flash_sale_per_user_limit`, tính cả đơn trước chưa hủy). `price`, `lineTotal` theo giá đang tính. |
| POST `/orders` (bổ sung) | Người mua | FLS-02 | Trong cùng giao dịch đặt hàng tăng số đã bán của dòng Flash bằng câu lệnh có điều kiện (còn đủ suất, khung còn chạy); không đủ → 409 `CHECKOUT_CHANGED` ("… không còn giá Flash Sale"). Dòng đơn lưu `flash_sale_item_id`. Hủy đơn con trả lại suất. |

### Voucher Free Ship (VCH-04)

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| POST/PUT `/admin/vouchers` (bổ sung) | Admin `FINANCE` | VCH-04 | `discountType` thêm `SHIPPING`: mã miễn phí vận chuyển, `value` = giảm phí ship tối đa (≥ 1.000đ), `minOrder` tính trên tổng tiền hàng sau voucher shop. Shop tạo `SHIPPING` ở `/shops/me/vouchers` → 400 ô `discountType`. |
| GET `/vouchers/platform` (bổ sung) | Mọi người | VCH-04 | Gồm cả mã `SHIPPING` đang chạy. |
| POST `/checkout/preview` (bổ sung) | Người mua | VCH-04 | Thêm `shippingVoucherCode` (bỏ trống = tự chọn mã giảm nhiều nhất, `null` = không dùng). Kết quả thêm `shippingVoucher`, `shippingVouchers`, `shippingDiscount`; mỗi đơn con thêm `shippingDiscount`. Mức giảm = min(`value`, tổng phí ship), chia theo phí ship từng đơn con, không đơn con nào giảm quá phí của mình; `total` đơn con trừ phần này. Gõ mã vận chuyển vào ô voucher sàn (hoặc ngược lại) → `voucherErrors` ghi rõ. |
| POST `/orders` (bổ sung) | Người mua | VCH-04 | Giữ lượt mã như voucher sàn (câu lệnh có điều kiện); đơn tổng lưu `shippingVoucherCode`, `shippingDiscount`; trả lượt khi cả đơn tổng bị hủy. |
| GET đơn hàng (người mua, shop, admin) (bổ sung) | | VCH-04 | Đơn tổng thêm `shippingVoucherCode`, `shippingDiscount`; đơn con thêm `shippingDiscount`. Giao thất bại (trả trước): hoàn `total − (shippingFee − shippingDiscount)`, tức tiền hàng sau voucher. |
| GET `/admin/reports/finance` (payment, bổ sung) | Admin `FINANCE` | VCH-04 | `summary.shippingSubsidy`: tổng phần giảm phí ship của đơn ghi nhận không bị hủy/giao thất bại (sàn chịu). |

## 11. Trợ lý AI tư vấn mua hàng (AI-01..05)

Quyết định ở `docs/phan-tich/17-quyet-dinh-tro-ly-ai.md`. Mô hình: Google Gemini (`ASSISTANT_MODEL`, các model dự phòng `ASSISTANT_FALLBACK_MODEL` cách nhau bằng dấu phẩy, khóa `GEMINI_API_KEY` trong `.env`). Chưa có khóa: trợ lý báo `ASSISTANT_NOT_CONFIGURED`, sàn vẫn chạy bình thường.

Quy tắc chung:

- Trợ lý **chỉ đọc**: tìm sản phẩm đang bán, xem chi tiết, so sánh, so giá giữa các shop, chính sách đang áp dụng, đơn của chính người hỏi. Không đặt, hủy đơn, không đụng tiền.
- Sản phẩm được nhắc bằng mã ngắn `[[P1]]`, đơn bằng `[[D1]]`; mã chỉ sinh ra khi công cụ trả dữ liệu thật, mã mô hình tự bịa bị bỏ. Web vẽ thẻ sản phẩm từ `cards` (giá, ảnh, tồn lấy từ database).
- Tra đơn chỉ gửi cho Gemini mã đơn, tên món, trạng thái, mốc thời gian; không gửi tên, số điện thoại, địa chỉ, tiền.
- Giới hạn là cấu hình (bảng `settings`): `assistant_enabled`, `assistant_daily_limit` (câu/người/ngày, giờ Việt Nam, câu trả lời lỗi không tính), `assistant_chat_max_questions`, `assistant_question_max_chars`.
- Model hết lượt trong phút (429) thì chờ 1,5 giây thử lại đúng model đó một lần; quá tải, lỗi, từ chối thì chạy lại cả lượt bằng model dự phòng kế tiếp; hết model thì lưu câu trả lời lỗi và báo bận.
- Chống bịa: câu trả lời liệt kê sản phẩm mà lượt đó chưa gọi công cụ nào, nhắc mã ngắn không có thật, hoặc câu hỏi về đơn mà chưa gọi `get_my_orders` thì máy chủ gửi sự kiện `reset` (xóa chữ đã hiện) và bắt mô hình tra lại, tối đa một lần.

### marketplace-service (`/api/market/v1`)

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET `/assistant/status` | Mọi người | AI-04 | `{ enabled, configured, questionsLeftToday, dailyLimit, maxQuestionChars }`; chưa đăng nhập thì `questionsLeftToday` = `dailyLimit`. Web chỉ hiện nút Trợ lý khi `enabled` và `configured`. |
| GET `/assistant/chats/current` | Người dùng đã đăng nhập | AI-01 | Cuộc trò chuyện gần nhất của mình hoặc `null`: `messages` (`index, role, text, refs, suggestions, feedback, error`), `cards` (mã ngắn → thẻ sản phẩm còn bán, giá mới), `orders` (mã ngắn → `{ id, code }`), `questionCount`, `maxQuestions`. |
| POST `/assistant/chats` | Người dùng đã đăng nhập | AI-01 | Mở cuộc mới. Tắt hoặc chưa cấu hình → 503 `ASSISTANT_DISABLED` / `ASSISTANT_NOT_CONFIGURED`. |
| POST `/assistant/chats/{chatId}/messages` | Chủ cuộc trò chuyện | AI-01..04 | `{ text, productId? }` (`productId`: sản phẩm khách đang xem ở trang sản phẩm, để trợ lý hiểu "máy này"; sai dạng → 400; sản phẩm không còn bán thì bỏ qua). Kiểm trước: trống → 400 `VALIDATION_FAILED`; dài quá → 400 `QUESTION_TOO_LONG`; không phải cuộc của mình → 404; đủ câu trong cuộc → 409 `CHAT_FULL`; đang trả lời câu trước → 409 `ASSISTANT_BUSY`; hết lượt trong ngày → 429 `DAILY_LIMIT`. Qua kiểm tra thì trả **200 `application/x-ndjson`**, mỗi dòng một sự kiện: `status` (đang chạy công cụ), `text` (mảnh chữ), `reset` (xóa chữ đã hiện khi chuyển model dự phòng), `cards`, `orders`, `done` (`message` đã lưu, `questionsLeftToday`), `error`. Header `X-Accel-Buffering: no` để NGINX không gom phản hồi. |
| PUT `/assistant/chats/{chatId}/messages/{index}/feedback` | Chủ cuộc trò chuyện | AI-05 | `{ value: 'up' | 'down' | null }`. Chỉ câu trả lời không lỗi; sai → 404. |
| GET `/admin/assistant/stats` | Admin `SYSTEM` | AI-05 | Hôm nay và 7 ngày: số câu hỏi, số người hỏi, hữu ích / không hữu ích, số lần lỗi, thời gian trả lời trung bình; 20 câu trả lời bị chê gần nhất kèm câu hỏi và model. |

Công cụ trợ lý gọi (không phải API công khai): `search_products`, `get_product`, `compare_products`, `get_offers`, `get_policies`, `get_my_orders` (`src/assistant/assistant.tools.ts`).

Kiểm chất lượng bằng Gemini thật: `pnpm --filter @san/marketplace-service eval:assistant -- --model <tên model>` (48 câu hỏi trên dữ liệu demo, gồm nhóm giọng văn; câu khuôn kiểu "Chắc chắn rồi", "Dưới đây là" bị tính trượt; báo cáo ở `services/marketplace-service/eval-results/`).

## 12. Banner trang chủ (ADM-03)

Chủ đồ án duyệt 01/12/2026 (thêm bảng `banners`). Vị trí: `HERO` (banner trượt, hiện tối đa 8), `SIDE` (2 ô nhỏ), `LAPTOP` (1 ảnh nền ô quảng cáo laptop). Vị trí chưa có banner đang hiện thì web dùng ảnh HK Shop có sẵn.

### marketplace-service (`/api/market/v1`)

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET `/banners` | Mọi người | ADM-03 | Banner không ẩn, theo `sort` rồi thời điểm tạo, đúng số chỗ mỗi vị trí: `{ id, slot, imageUrl, alt, link }`. |
| GET `/admin/banners` | Admin `SYSTEM` | ADM-03 | Mọi banner, thêm `sort, hidden, createdAt`. |
| POST `/uploads/banner-image` | Admin `SYSTEM` | ADM-03 | JPG/PNG/WebP, tối đa 3 MB (`BANNER_MAX_MB`). Trả `{ url }`. Lỗi như các API tải ảnh khác. |
| POST `/admin/banners` | Admin `SYSTEM` | ADM-03 | `{ slot, imageUrl, alt, link, sort?, hidden? }`. Ảnh không tải từ API trên → 400 `INVALID_BANNER_IMAGE`. `link` chỉ là trang trong sàn (bắt đầu bằng một dấu `/`). Ghi nhật ký `CREATE_BANNER`. |
| PATCH `/admin/banners/{bannerId}` | Admin `SYSTEM` | ADM-03 | Gửi mục muốn đổi. Ghi nhật ký `UPDATE_BANNER` khi có thay đổi. |
| DELETE `/admin/banners/{bannerId}` | Admin `SYSTEM` | ADM-03 | Xóa hẳn (file ảnh giữ trong MinIO). Ghi nhật ký `DELETE_BANNER`. |

## 13. Cấu hình công khai

`GET /public-config` ở cả 4 service, không cần đăng nhập, để web hiện đúng con số đang dùng thay vì chép lại trong code. Không trả khóa, địa chỉ đối tác hay ngưỡng kiểm tra đơn.

| Service | Trả về |
| --- | --- |
| marketplace | `settings` (con số chính sách có cờ `public` trong `settings.ts`: hạn thanh toán, hạn xác nhận, hạn trả hàng, hạn đánh giá…), `limits` (cỡ và số ảnh, giá, tồn… đọc từ `.env`), `shipping` `{ simulated, sandbox }` |
| payment | `settings` (phí sàn, mức rút tối thiểu), `limits` (biên lai, file COD), `payment` `{ simulated, sandbox }` |
| approval | `settings` (hạn kiểm tra đơn, hạn phân xử) |
| user | `limits` (mã email, sổ địa chỉ) |

`simulated`: đang chạy phần mô phỏng của sàn; `sandbox`: đang nối môi trường thử của đối tác. Web hiện nhãn tương ứng ở chỗ thanh toán và vận đơn.

POST `/auth/register` (user, bổ sung): cả sàn đã gửi đủ `CODES_PER_HOUR_MAX` mã trong một giờ → 429 `TOO_MANY_REQUESTS`. `/auth/resend-verification`, `/auth/forgot-password` vẫn trả 202 nhưng không gửi thêm.

Tài liệu API tự sinh (mục 8) tắt ở production, `SWAGGER_ENABLED=true` để mở.

## 14. Nội dung sàn do admin đặt (ADM-04..06)

Quyết định ở `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md`. Tất cả ở marketplace-service, API sửa cần bộ quyền `SYSTEM` và ghi nhật ký. Ảnh tải bằng POST `/uploads/banner-image`; ảnh không tải từ đó → 400 `INVALID_BANNER_IMAGE`.

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET `/home-sections` | Mọi người | ADM-04 | Các khối đang hiện theo thứ tự: `{ key, type, title, config, products?, shops? }`. Khối tự chọn kèm sẵn thẻ sản phẩm/shop còn đang bán. Chưa tùy chỉnh: bố cục mặc định, khu nổi bật theo 2 danh mục cấp 1 đứng đầu. |
| GET `/admin/home-sections` | Admin `SYSTEM` | ADM-04 | `{ customized, sections }`, cả khối ẩn. |
| POST `/admin/home-sections/customize` | Admin `SYSTEM` | ADM-04 | Chép bố cục mặc định thành dữ liệu. Đã tùy chỉnh → 409 `ALREADY_CUSTOMIZED`. |
| POST `/admin/home-sections/reset` | Admin `SYSTEM` | ADM-04 | Bỏ mọi tùy chỉnh, nhật ký giữ bố cục vừa bỏ. |
| POST/PATCH/DELETE `/admin/home-sections[/{id}]` | Admin `SYSTEM` | ADM-04 | Cấu hình kiểm theo loại khối (`src/sections/section-config.ts`), sai → 400 `VALIDATION_ERROR` với ô `config.…`. 409: `NOT_CUSTOMIZED`, `SECTION_EXISTS` (khối chỉ có một), `TOO_MANY_SECTIONS` (30), `LAST_SECTION`. |
| PUT `/admin/home-sections/order` | Admin `SYSTEM` | ADM-04 | `{ ids }` đủ mọi khối; thiếu hoặc thừa → 409 `SECTIONS_CHANGED`. |
| GET `/pages`, `/pages/{slug}` | Mọi người | ADM-05 | Trang đang hiện; ẩn hoặc không có → 404. |
| GET/POST/PATCH/DELETE `/admin/pages[/{id}]` | Admin `SYSTEM` | ADM-05 | Trùng đường dẫn → 409 `SLUG_TAKEN`. Trang mà form đăng ký, mở shop bắt đồng ý: không xóa, ẩn, đổi đường dẫn (409 `PAGE_REQUIRED`). Nội dung định dạng đơn giản, `{{biến}}` web thay bằng con số đang dùng. |
| GET `/site` | Mọi người | ADM-06 | `{ brand, contact, footer, theme, assistant }`, mục chưa đặt là mặc định. |
| PUT `/admin/site/{brand\|contact\|footer\|theme\|assistant}`, DELETE `/admin/site/{key}` | Admin `SYSTEM` | ADM-06 | Đặt / về mặc định. Link chân trang chỉ nhận trang trong sàn hoặc `https://`; màu có độ tương phản với chữ trắng dưới 3 → 400. `assistant` (HC-01, HC-02): `{ name (2–30), samples, productSamples }`, mỗi danh sách tối đa 6 câu 5–80 ký tự, không trùng; trợ lý và lời dặn cho mô hình dùng tên này. |

GET `/products/{id}` (bổ sung): thêm `createdAt`. user-service lấy tên sàn từ GET `/site` (nhớ 10 phút) làm tên người gửi email; không lấy được thì dùng `MAIL_FROM`.

## 15. Thương hiệu, thông số, bộ lọc danh mục (CAT-05, CAT-06)

Quyết định ở `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md` mục 1, 2, 7. Tất cả ở marketplace-service. Ảnh danh mục và logo hãng tải bằng POST `/uploads/catalog-image` (`MODERATION`, tối đa 2 MB); ảnh không tải từ đó → 400 `INVALID_BANNER_IMAGE`.

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET `/brands` | Mọi người | CAT-05 | Hãng đang dùng: `{ name, slug, logoUrl }`. |
| GET/POST `/shops/me/brands` | Seller | CAT-05 | Hãng đang dùng và đề xuất của shop đang chờ. Đề xuất (`{ name }`) gắn được ngay cho hàng của shop, chưa hiện ra sàn; gửi lại cùng tên trả đề xuất cũ. 409: `BRAND_EXISTS`, `BRAND_PENDING` (shop khác đang đề xuất), `BRAND_HIDDEN` (đã từ chối hoặc ngừng dùng). |
| GET/POST/PATCH/DELETE `/admin/brands[/{id}]` | Admin `MODERATION` | CAT-05 | Lọc `status` (ACTIVE, PENDING, HIDDEN), `q`. Mã `slug` sinh từ tên bỏ dấu, trùng → 409 `BRAND_EXISTS`. Từ khóa tự bỏ dấu, luôn có tên hãng. Ẩn: hàng vẫn bán, không hiện hãng. Xóa khi chưa có sản phẩm (409 `BRAND_IN_USE`). |
| POST `/admin/brands/{id}/decision` | Admin `MODERATION` | CAT-05 | `{ decision: APPROVE\|REJECT, reason? }`, từ chối phải có lý do; từ chối thì gỡ hãng khỏi sản phẩm đang gắn. Báo cho shop. Đã quyết định → 409 `BRAND_DECIDED`. |
| GET `/categories/{id}/specs` | Mọi người | CAT-06 | Mẫu thông số đang dùng: của danh mục, chưa đặt thì của danh mục cha. `[{ key, label, options?, filterable }]`. |
| GET `/products/filters?categoryId=` | Mọi người | CAT-05, 06 | `{ brands, specs: [{ key, label, values }] }` kèm số sản phẩm. Gửi kèm `brand`, `specs`, giá, sao đang chọn: mỗi bộ lọc đếm trên các bộ lọc còn lại. |

API cũ bổ sung:

- GET `/categories`: mỗi danh mục thêm `imageUrl`, `priceRanges` (`[{ min?, max? }]`, đã tính theo danh mục cha).
- POST/PATCH `/admin/categories`: thêm `imageUrl`, `specTemplate` (tối đa 30 ô, ô đang có gửi lại đúng `key` để giữ dữ liệu sản phẩm, ô mới hệ thống đặt mã theo tên), `priceRanges` (tối đa 6). Mảng rỗng = theo danh mục cha. Lỗi báo theo ô `specTemplate.2.label`, `priceRanges.0`.
- GET `/products`: `brand` dùng được cả khi không có `q`, nhận một hoặc nhiều mã hãng cách nhau bởi dấu phẩy (tối đa 10, ví dụ `samsung,xiaomi`: hàng của hãng nào trong số đó cũng ra; `/products/filters` nhận như vậy); thêm `specs` là JSON mã ô → các giá trị, ví dụ `{"ram":["8 GB","12 GB"]}` (tối đa 10 ô, mỗi ô 10 giá trị). Từ khóa khớp cả tên thương hiệu. `search.facets.brands` và `understood` lấy từ bảng thương hiệu, không đoán từ tên.
- GET `/products/{id}`: thêm `brand` (chỉ hãng đang dùng), `specs` (`[{ label, value }]`, nhãn theo mẫu hiện tại).
- POST/PUT `/shops/me/products`: thêm `brandId` (null = không có; không gửi = giữ nguyên khi sửa; không dùng được → 400 `INVALID_BRAND`) và `specs` (tối đa 40 dòng; ô có danh sách chỉ nhận giá trị trong danh sách; trùng tên, thiếu tên, thiếu giá trị → 400 theo ô `specs.2.value`; không gửi = giữ nguyên).

## 16. Công cụ người bán (SHP-08..12)

Quyết định ở `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md` mục 2 và 8. Tất cả ở marketplace-service, seller của shop đã duyệt (409 `SHOP_NOT_ACTIVE`).

| API | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- |
| GET/POST/PATCH/DELETE `/shops/me/groups[/{id}]`, PUT `/shops/me/groups/order` | Seller | SHP-08 | Nhóm hàng riêng, tối đa 30 nhóm, mỗi nhóm 200 sản phẩm của shop theo thứ tự. 409: `GROUP_EXISTS`, `TOO_MANY_GROUPS`, `GROUPS_CHANGED`. |
| PATCH `/shops/me/products/{id}/pin` | Seller | SHP-08 | `{ pinned }`, tối đa 20 sản phẩm ghim (409 `TOO_MANY_PINNED`). |
| GET `/shops/{id}/sections` | Mọi người | SHP-08 | Các khối trang shop đang hiện, kèm sẵn thẻ của hàng tự chọn. Shop bị đình chỉ → rỗng. Chưa tùy chỉnh: voucher, danh mục, hàng ghim, các nhóm, bán chạy, mới về. |
| `/shops/me/sections` (GET, POST, PATCH, DELETE, PUT order, POST customize/reset) | Seller | SHP-08 | Như trang chủ (mục 14) nhưng chỉ các loại `VOUCHERS`, `CATEGORIES`, `PRODUCTS`, `IMAGES`, `TEXT` (400 `INVALID_SECTION_TYPE`); hàng, nhóm phải của chính shop; ảnh tải bằng POST `/uploads/shop-page-image`. Không ghi nhật ký admin. |
| GET/PUT `/shops/me/auto-reply` | Seller | SHP-11 | `{ welcome, away: { text, from, to } \| null, faqs: [{ question, answer }] }`, tối đa 10 câu hỏi. |
| POST `/shops/me/products/bulk` | Seller | SHP-12 | `{ ids (tối đa 100), action: SHOW\|HIDE\|PIN\|UNPIN\|ADD_TO_GROUP\|PRICE, groupId?, percent? }` → `{ updated, skipped: [{ id, name, reason }] }`. Giá làm tròn tới nghìn, ra ngoài khoảng giá thì bỏ qua sản phẩm đó. |
| POST `/shops/me/orders/bulk-confirm` | Seller | SHP-12 | `{ ids (tối đa 50) }` → `{ confirmed, failed: [{ id, code, reason }] }`; đơn lỗi không chặn đơn khác. |
| GET `/shops/me/products/export`, GET `/shops/me/orders/export?from&to&status` | Seller | SHP-12 | File `.xlsx`. Đơn: tối đa 366 ngày, 5.000 đơn (409 `TOO_MANY_ROWS`). |

API cũ bổ sung:

- PATCH `/shops/me`: `onVacation`, `vacationNote`, `vacationUntil` (SHP-09); `freeShipMinOrder` (null = tắt), `freeShipMax` (null = miễn hết phí) (SHP-10).
- GET `/products/{id}` (`shop`), GET `/shops/{id}`, GET `/cart` (từng shop): thêm `vacation: { note, until } | null`, `freeShip: { minOrder, max } | null`; GET `/shops/{id}` thêm `groups`.
- GET `/products`: thêm `groupId`, `pinned=true`; không chọn cách sắp xếp thì theo thứ tự shop xếp / ghim sau đứng trước.
- Shop tạm nghỉ: thêm giỏ → 409 `SHOP_ON_VACATION`; dòng giỏ và dòng đặt hàng có `state = SHOP_ON_VACATION`, không đặt được. Quá `vacationUntil` tự bán lại.
- POST `/checkout/preview`, đơn hàng: thêm `shopShippingDiscount` (phần phí ship shop chịu). Người mua trả = tiền hàng − voucher shop − voucher sàn + phí ship − `shopShippingDiscount` − `shippingDiscount`. Mã miễn phí vận chuyển của sàn tính trên phần phí còn lại.
- GET `/shops/me/earnings` (payment-service): thêm `shopShippingDiscount`, đã trừ trong `sellerAmount`.
- Tin nhắn chat: thêm `auto` (shop trả lời tự động); GET `/conversations` thêm `shop.faqs` (chỉ vai người mua).

## 17. Công cụ người mua (ACC-06, ACC-07, VCH-05, ORD-06..08)

Quyết định ở `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md` mục 3 và 9.

| API | Service | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- | --- |
| POST `/uploads/avatar` | M | Người đã đăng nhập | ACC-06 | JPG/PNG/WebP, tối đa `LOGO_MAX_MB`; lưu ở `avatars/{userId}/` trong bucket công khai, trả `{ url }`. |
| PATCH `/me` (thêm `avatarUrl`) | U | Chính mình | ACC-06 | `null` = gỡ ảnh. Ảnh phải nằm ở `<PUBLIC_FILE_URL>/<bucket>/avatars/{userId}/<uuid>.<đuôi>`, khác thì 400 `INVALID_AVATAR`. Đổi tên hoặc ảnh thì phát `user.profile_updated`. Kết quả đăng nhập/làm mới vé thêm `user.avatarUrl`. |
| POST `/me/email` | U | Chính mình | ACC-07 | `{ newEmail, password? }` (tài khoản chỉ có Google thì không cần mật khẩu). Gửi mã tới email đang dùng và email mới, lưu `pendingEmail`. 400 `WRONG_PASSWORD`; 409 `EMAIL_TAKEN`; 429 `RESEND_TOO_SOON` (`details.retryAfter`), `TOO_MANY_CODES`; 503 `MAIL_SEND_FAILED`. |
| POST `/me/email/confirm` | U | Chính mình | ACC-07 | `{ oldCode, newCode }`. Sai thì 400 `CODE_INVALID` kèm lỗi theo ô, mã đúng vẫn dùng lại được; 409 `NO_PENDING_EMAIL`, `EMAIL_TAKEN`. Đổi xong đăng xuất thiết bị khác, báo về email cũ; web gọi `/auth/refresh` để vé mang email mới. |
| GET `/me/notification-settings` | U | Chính mình | Tài liệu 26 | `{ mutedEmailGroups }`: nhóm email đang tắt (`BUYER`, `SELLER`, `AFFILIATE`, `ADMIN`); rỗng = nhận đủ. |
| PUT `/me/notification-settings` | U | Chính mình | Tài liệu 26 | `{ mutedEmailGroups }` gửi đủ danh sách nhóm muốn tắt; bỏ trùng, trả theo thứ tự cố định. Nhóm lạ → 400. Thư bảo mật luôn gửi. |
| PATCH `/shops/me` (thêm `lowStockThreshold`) | M | Chủ shop | Tài liệu 26 | Ngưỡng báo sắp hết hàng (1–100.000), `null` = tắt. |
| DELETE `/me/email` | U | Chính mình | ACC-07 | Bỏ yêu cầu đang chờ (xóa `pendingEmail` và mã chưa dùng). |
| GET `/me/vouchers?tab=USABLE\|USED\|EXPIRED` | M | Buyer | VCH-05 | Voucher đã lưu kèm `shop`, `savedAt`, `usedByMe` và `counts` của 3 tab. USABLE gồm cả sắp diễn ra, sắp hết hạn trước. |
| GET `/me/vouchers/ids` | M | Buyer | VCH-05 | `{ ids }`: voucher đã lưu còn hạn, để web hiện "Đã lưu". |
| POST `/me/vouchers` | M | Buyer | VCH-05 | `{ code }` (không phân biệt hoa thường). Đã lưu thì trả lại như cũ. 404 `VOUCHER_NOT_FOUND`; 409 `VOUCHER_ENDED`, `VOUCHER_SOLD_OUT`. |
| DELETE `/me/vouchers/{voucherId}` | M | Buyer | VCH-05 | Bỏ khỏi kho; không có trong kho cũng trả 204. |
| POST `/cart/reorder` | M | Buyer | ORD-06 | `{ shopOrderId }` (đơn của người khác → 404) → `{ itemIds, notices: [{ productName, variantName, message }], count }`. Mỗi phân loại thêm đúng số đã mua, không quá số còn bán được, giỏ có sẵn thì giữ số lớn hơn; giỏ chỉ chọn sẵn các dòng vừa thêm. |

API cũ bổ sung:

- POST `/checkout/preview`: mỗi voucher trong `vouchers`, `platformVouchers`, `shippingVouchers` thêm `saved`. Bỏ trống mã thì **chỉ tự áp voucher đã lưu** giảm nhiều nhất; mã người mua chọn hoặc gõ (còn hạn) thì tự lưu vào kho trước khi tính.
- POST `/orders`: thêm `notes: [{ shopId, note }]` (tối đa 200 ký tự, trống thì bỏ, shop không có trong đơn thì bỏ qua). Đơn con của người mua và của shop thêm `buyerNote`; file Excel đơn của shop thêm cột "Lời nhắn của người mua".
- GET `/orders`: thêm `q` (mã đơn bắt đầu bằng, tên shop hoặc tên sản phẩm chứa, không phân biệt dấu), dùng chung với `tab`.
- GET `/products/{id}/reviews`, `/shops/{id}/reviews`, `/shops/me/reviews`: thêm `buyerAvatar` (ảnh hiện tại; tên che bớt giữ như lúc đánh giá).
- `/conversations`: `buyer` thêm `avatarUrl`; `buyer.name` là tên hiện tại khi người mua đã đổi tên.

## 18. Công cụ quản trị (MOD-02, MOD-03, ADM-07, FLS-04, FLS-05, MSG-03, RPT-03)

Quyết định ở `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md` mục 4 và 10.

| API | Service | Ai gọi | Mã | Quy tắc |
| --- | --- | --- | --- | --- |
| GET `/admin/products`, `/admin/products/{id}` | M | `MODERATION` | MOD-02 | Mọi sản phẩm; `q` tìm tên sản phẩm hoặc tên shop không phân biệt dấu, lọc `status`, `shopId`, `categoryId`; kèm `counts` theo trạng thái. Chi tiết xem được cả hàng ẩn, hàng đã gỡ. |
| POST `/admin/products/{id}/remove` | A | `MODERATION` | MOD-02 | `{ reason (5–500) }`. approval hỏi marketplace `GET /admin/products/{id}` bằng vé của chính admin. 403 `SELF_MODERATION_FORBIDDEN`; 409 `ALREADY_REMOVED`. Báo cáo đang chờ về sản phẩm này thành đã xử lý. Phát `product_moderation.decided`. Khôi phục dùng API MOD-01 có sẵn. |
| GET `/admin/reviews`, `/admin/reviews/{id}` | M | `MODERATION` | MOD-03 | Mọi đánh giá, tên người viết đầy đủ; lọc `q`, `rating`, `removed`, `withImages`, `productId`, `shopId`. |
| POST `/admin/reviews/{id}/remove`, `/restore`; GET `/admin/reviews/{id}/decisions` | A | `MODERATION` | MOD-03 | `{ reason }`. Chủ shop được đánh giá và người viết không tự xử lý. 409 `ALREADY_REMOVED`, `NOT_REMOVED`. Phát `review_moderation.decided`. |
| GET `/reasons` | M | Mọi người | ADM-07 | Lý do của nhóm người mua và người bán. |
| GET `/admin/reasons`; PUT, DELETE `/admin/reasons/{nhóm}` | M | Xem: mọi admin; sửa: `SYSTEM` | ADM-07 | PUT thay cả nhóm `{ items: [{ code?, label (5–100), hint?, kind? }] }`, 1–20 lý do, không trùng chữ, không đặt "Khác"; nhóm `RETURN` phải có `kind` (`ITEM` lỗi hàng, `SHOP` lỗi shop). DELETE về mặc định. |
| GET `/admin/flash-sales/hours` | M | `SYSTEM`, `MODERATION` | FLS-04 | Giờ đang dùng, lần đổi đang chờ, giờ mặc định (`FLASH_SALE_HOURS`). |
| PUT `/admin/flash-sales/hours`, DELETE `/admin/flash-sales/hours/next` | M | `SYSTEM` | FLS-04 | `{ hours, from, force? }`, `from` từ ngày mai tới 60 ngày. Khung bị bỏ đang có hàng → 409 `FLASH_SLOTS_IN_USE` (`details`: slots, products, shops); gửi lại `force` thì gỡ hàng và báo từng shop. |
| GET `/admin/flash-sales?startAt` | M | `SYSTEM`, `MODERATION` | FLS-05 | Sản phẩm của một khung, kể cả đã gỡ. |
| POST `/admin/flash-sales/remove`, `/restore` | M | `MODERATION` | FLS-05 | `{ startAt, productId, reason }`, khung chưa kết thúc (409 `FLASH_SALE_ENDED`). Báo shop, ghi nhật ký. |
| GET `/admin/announcements`, `/admin/announcements/audience?audience` | M | `SYSTEM` | MSG-03 | Lịch sử gửi kèm số người nhận, đã đọc; số người sẽ nhận. |
| POST `/admin/announcements` | M | `SYSTEM` | MSG-03 | Header `Idempotency-Key`. `{ audience: ALL\|BUYERS\|SELLERS\|AFFILIATES, title (5–150), content (10–500), link? }`, `link` chỉ trang trong sàn. 409 `NO_RECIPIENTS`, `IDEMPOTENCY_KEY_REUSED`. Người nhận chốt lúc gửi. |
| POST `/admin/announcements/{id}/recall` | M | `SYSTEM` | MSG-03 | Xóa khỏi hộp thông báo của mọi người. 409 `ALREADY_RECALLED`. |
| GET `/admin/users/ids?after&limit` | U | `SYSTEM` | MSG-03 | Mã tài khoản khách đang hoạt động (không có tài khoản quản trị, tài liệu 28), mỗi đợt tối đa 1.000; marketplace gọi bằng vé của admin. |
| GET `/shops/me/reports/overview` | M | Seller | RPT-03 | Việc đang chờ, đơn hôm nay/hôm qua/7 ngày/7 ngày trước, từng ngày, 5 sản phẩm bán chạy. |
| GET `/admin/reports/overview` | M | Mọi admin | RPT-03 | Chỉ trả phần của bộ quyền: `sales` (SYSTEM, FINANCE), `platform` (SYSTEM), `moderation`, `support`. |
| GET `/admin/overview` | A | Mọi admin | RPT-03 | Số hồ sơ, báo cáo, tranh chấp, đơn lớn, rút tiền, điều chỉnh đang chờ theo bộ quyền. |
| GET `/admin/reports/overview` | P | `FINANCE` | RPT-03 | Khoản hoàn cần hoàn tay, yêu cầu rút chờ chuyển khoản. |
| GET `/admin/users/overview` | U | `SYSTEM` | RPT-03 | Người dùng đang hoạt động, bị khóa, mới trong 7 ngày. |

API cũ bổ sung:

- POST `/orders/{id}/shop-orders/{id}/returns`: `reason` là mã trong nhóm `RETURN` của GET `/reasons` (không còn trong danh sách → 400). Yêu cầu trả hàng thêm `reasonLabel` (chữ lúc gửi); hồ sơ tranh chấp thêm `returnData.reasonLabel`.
- POST `/reports` (approval): `reason` là mã trong nhóm `REPORT`, approval hỏi marketplace GET `/reasons`; báo cáo thêm `reasonLabel`.
- GET `/me/reviews`: thêm `removedReason`; sửa đánh giá đã gỡ → 409 `REVIEW_REMOVED`. Danh sách công khai và của shop không có đánh giá đã gỡ.
- GET `/shops/me/flash-sales`: thêm `removedReason`; đăng ký lại sản phẩm đã gỡ vào khung đó → 409 `FLASH_SALE_REMOVED`.
- Realtime: thêm `notification:refresh` (thông báo gửi nhóm hoặc thu hồi), web tải lại hộp thông báo.

## 19. Thử tải Flash Sale (tài liệu 20)

| API | Ai gọi | Quy tắc |
| --- | --- | --- |
| GET `/admin/flash-sales/monitor?startAt` | `SYSTEM`, `MODERATION` | Phòng theo dõi: các suất của một khung (bỏ trống = mọi suất đang chạy lúc này), mỗi suất có `quantity`, `sold`, `activeLines` (số món trong đơn giá Flash còn hiệu lực), `normalOrders` (đơn giá thường cùng phân loại trong khung); `totals`; `consistent` = đã bán không vượt số suất và khớp số món trong đơn. |

- Realtime: thêm `flash:changed` (đơn giá Flash vừa được đặt hoặc hủy), chỉ gửi tới phòng `flash-monitor`. Trình duyệt gửi `flash-monitor:join` để vào phòng (chỉ admin `SYSTEM` hoặc `MODERATION` được nhận vào), `flash-monitor:leave` để rời.
- Phí GHN (SHIP-01): giá GHN nhớ theo tuyến (nơi gửi, nơi nhận, cân nặng) 5 phút trong từng bản service; phí dự phòng khi GHN lỗi không nhớ.

## 20. Sức khỏe hệ thống (tài liệu 22)

Có sẵn ở **cả 4 service** (gói chung `packages/nest-common`, như `/admin/audit-logs`). Trang `/quan-tri/suc-khoe-he-thong` gọi thẳng từng service mỗi 5 giây.

| API | Ai gọi | Quy tắc |
| --- | --- | --- |
| GET `/admin/system/health` | Admin `SYSTEM` | Tình trạng **bản service đã trả lời**: `service`, `instance` (tên pod), `version` (mã commit, `null` khi dev), `startedAt`, `uptimeSeconds`, `memoryMb`, `checkedAt`; `database` `{ ok, latencyMs, error }`; `rabbitmq` `{ connected, queues: [{ event, ready, consumers, retry, failed }], error }` (mỗi loại sự kiện service nhận: hàng chính, `.retry`, `.dlq`); `outbox` `{ pending, oldestPendingAt }` (`null` khi database lỗi); `jobs` `{ running, items: [{ name, cron, lastCompletedAt, failed24h, waiting, active }], error }`. Mỗi phần kiểm tối đa 3 giây; phần nào lỗi thì ghi `error` của phần đó, vẫn trả 200. |
| POST `/admin/system/failed-events/replay` | Admin `SYSTEM` | `{ reason, event? }` (`reason` bắt buộc, tối đa 500 ký tự; `event` bỏ trống = mọi loại). Chuyển tin trong hàng lỗi `.dlq` về hàng chính, bỏ đếm số lần thử; mỗi tin chờ RabbitMQ xác nhận rồi mới xóa khỏi `.dlq`; tối đa 1.000 tin mỗi lần. Trả `{ replayed }`. Chưa kết nối RabbitMQ → 503 `RABBITMQ_UNAVAILABLE`. Ghi nhật ký `REPLAY_FAILED_EVENTS` (đối tượng `QUEUE`, mã là tên sự kiện hoặc `ALL`). |
