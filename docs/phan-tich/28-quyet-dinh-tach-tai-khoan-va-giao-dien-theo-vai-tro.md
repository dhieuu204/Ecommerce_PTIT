# Quyết định: tài khoản quản trị riêng, giao diện theo vai trò

Chủ đồ án chốt ngày 06/12/2026 qua bảng câu hỏi.

> **Đổi 13/12/2026 (chủ đồ án):** quản trị viên đăng nhập **chung trang `/dang-nhap`** với khách; đăng nhập xong web tự đưa vào `/quan-tri`. Đường `/quan-tri/dang-nhap` chỉ còn chuyển hướng về `/dang-nhap`; cổng đăng nhập không còn trả `STAFF_ACCOUNT` (cổng admin vẫn trả `NOT_STAFF` cho tài khoản khách). Phần còn lại giữ nguyên: tài khoản quản trị vẫn là tài khoản nhân viên riêng, không mua, không mở shop, không làm CTV, không chat (các API khách vẫn trả 403 `STAFF_ACCOUNT`), không đăng nhập bằng Google. Các dòng nói "chỉ đăng nhập ở `/quan-tri/dang-nhap`" bên dưới là quyết định cũ.

Trước đây admin đăng nhập chung trang với khách, về trang mua hàng, thấy giỏ hàng, tin nhắn và Kênh người bán. Kế hoạch gốc (mục 3) còn cho phép "một tài khoản vừa mua vừa bán" kể cả admin.

Ở Kênh người bán và khu Cộng tác viên, menu tài khoản vẫn hiện đủ mục của người mua. Chuông thông báo trộn chung tin đơn mua, tin shop và tin CTV.

## 1. Đã chốt

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| 1 | Tách tài khoản quản trị | **Tài khoản nhân viên riêng.** Tài khoản có bộ quyền admin chỉ đăng nhập ở `/quan-tri/dang-nhap`, gõ `/admin` cũng tự chuyển về đó. Trang này không có nút Google, không có nút đăng ký. Admin không đặt hàng, không mở shop, không đăng ký CTV, không mở chat với shop; server chặn những việc này. Muốn thử phía mua thì dùng tài khoản khách trong cửa sổ ẩn danh. |
| 2 | Tạo admin mới | Admin hệ thống **tạo tài khoản nhân viên mới** ở "Người dùng và quyền" (email riêng, họ tên, bộ quyền, lý do). Hệ thống gửi thư mời, nhân viên tự đặt mật khẩu ở `/quan-tri/quen-mat-khau`. Không cấp quyền cho tài khoản khách nữa. Nhân viên luôn có ít nhất một bộ quyền; muốn thôi cho truy cập thì khóa tài khoản. |
| 3 | Đường vào trang quản trị | Trang đăng nhập khách và footer **không có link** sang trang quản trị. |
| 4 | Menu tài khoản ở Kênh người bán / Cộng tác viên | **Gọn theo khu**, chỉ còn: Về trang mua hàng, chuyển sang khu kia (nếu có), Hồ sơ tài khoản, Đăng xuất. |
| 5 | Chuông thông báo | **Tách theo khu.** Khu mua hàng chỉ hiện tin của người mua; Kênh người bán chỉ hiện tin của shop; khu CTV chỉ hiện tin của CTV. Khu Quản trị không có chuông, vì việc chờ đã báo qua email (tài liệu 26). |
| 6 | Nút "Kênh người bán" trên header | **Chỉ hiện khi đã có shop.** Chưa có shop thì vào menu tài khoản → "Mở shop". Mục CTV hiện "Đăng ký cộng tác viên" khi chưa là CTV. |

## 2. Cách làm

**user-service**
- `POST /auth/login` nhận thêm `portal`: `shop` (mặc định) hoặc `admin`. Chỉ kiểm sau khi đúng mật khẩu, để người ngoài không dò được email nào là admin.
  - Tài khoản quản trị đăng nhập ở cổng shop: 403 `STAFF_ACCOUNT`.
  - Tài khoản khách đăng nhập ở cổng admin: 403 `NOT_STAFF`.
- Đăng nhập Google từ chối tài khoản quản trị (`?error=staff_account`) và không gộp Google vào tài khoản đó.
- `POST /admin/users/staff` tạo nhân viên: ACTIVE, chưa có mật khẩu, ghi nhật ký `CREATE_STAFF`, gửi thư mời.
- `PUT /admin/users/{id}/permissions` chỉ cho nhân viên, nếu không thì 409 `NOT_STAFF`. Danh sách quyền không được rỗng.
- `GET /admin/users` lọc thêm `kind=STAFF|CUSTOMER`.
- `GET /admin/users/ids`, dùng cho thông báo gửi nhóm, bỏ tài khoản quản trị.

**marketplace-service**
- Các API sau trả 403 `STAFF_ACCOUNT` khi vé đăng nhập có bộ quyền (không cần gọi user-service):
  - thêm giỏ hàng;
  - xem trước và đặt hàng;
  - nộp hồ sơ mở shop;
  - nộp hồ sơ CTV;
  - mở chat với shop.
- Bảng `notifications` thêm cột `area` (BUYER | SELLER | AFFILIATE), không thêm bảng mới.
  - Khu mặc định theo nhóm của loại thông báo.
  - Một số trường hợp đặt riêng:
    - kết quả duyệt hồ sơ mở shop và hồ sơ CTV ở khu mua hàng, vì lúc đó người dùng chưa vào được khu kia;
    - rút tiền theo chủ ví;
    - chat theo bên nhận;
    - thông báo gửi nhóm theo nhóm nhận.
  - Migration gán khu cho thông báo cũ theo đường dẫn và nhóm nhận.
- `GET /me/notifications`, `GET /me/notifications/unread-count`, `POST /me/notifications/read-all` nhận `area`. Bỏ trống thì lấy mọi khu, nên bản cũ vẫn chạy.

**web**
- Trang `/quan-tri/dang-nhap` và `/quan-tri/quen-mat-khau` có nền màu than, ngoài khung khu mua hàng.
- Chưa đăng nhập mà vào `/quan-tri/...` thì sang trang đăng nhập quản trị.
- Tài khoản quản trị ở khu mua hàng:
  - header chỉ có nút Quản trị;
  - không có giỏ, tin nhắn, chuông, trợ lý AI, nút mua, nút chat với shop;
  - trang Tài khoản chỉ còn Hồ sơ và Đổi mật khẩu;
  - các trang giỏ, đặt hàng, tin nhắn, Kênh người bán, CTV tự chuyển về Quản trị.
- Cài đặt email: tài khoản quản trị chỉ có nhóm "việc chờ của admin"; tài khoản khách không có nhóm này.
- Kênh người bán và khu CTV có trang "Thông báo" riêng (`/kenh-nguoi-ban/thong-bao`, `/cong-tac-vien/thong-bao`).

## 3. Dữ liệu demo

`admin@example.com` vẫn là tài khoản quản trị đủ 4 bộ quyền, chỉ đăng nhập ở `/quan-tri/dang-nhap`. Tài khoản này không có shop hay đơn trong dữ liệu demo nên không phải đổi gì.
