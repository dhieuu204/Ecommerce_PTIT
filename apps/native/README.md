# HK Shop: app native (`apps/native`)

App điện thoại viết bằng **React Native + Expo** (SDK 58, expo-router), có 3 khu như web: mua hàng, Kênh người bán, quản trị (chưa đủ tính năng của web, xem mục Việc còn lại). Gọi cùng API với web qua gateway (`/api/*`), dùng chung kiểu dữ liệu (`src/lib/*-types.ts` chép từ `apps/web/src/lib`).

## Cấu trúc

- `src/app/`: màn hình theo đường dẫn (expo-router): `(tabs)` khu mua hàng, `seller/` Kênh người bán, `admin/` quản trị, `assistant.tsx` Trợ lý AI.
- `src/components/ui.tsx`: bộ component dùng chung (màu, bo góc theo CLAUDE.md, font Plus Jakarta Sans, header gradient).
- `src/features/`: phần dùng chung theo khu (shopping, account, seller, admin, chat, assistant).
- `src/lib/api.ts`: gọi API. Access token giữ trong bộ nhớ; refresh token (cookie `san_refresh`) đọc từ `Set-Cookie`, lưu bằng expo-secure-store và tự gửi lại khi làm mới phiên. `apiStream` đọc phản hồi NDJSON (trợ lý AI) bằng `expo/fetch`.

## Chạy trên điện thoại Android (máy dev Linux)

Cần JDK 21, Android SDK (platform 36), điện thoại bật gỡ lỗi USB, backend chạy ở `localhost:8080` (`pnpm app:up`).

```bash
pnpm install
cd apps/native
pnpm reverse                      # adb reverse 8080 (API), 9000 (ảnh MinIO), 8081 (Metro)
pnpm exec expo prebuild --platform android --no-install
cd android && JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/debug/app-debug.apk
cd .. && pnpm start               # Metro, sửa code là app cập nhật ngay
```

Địa chỉ máy chủ: `EXPO_PUBLIC_SERVER_URL`, hoặc `extra.serverUrl` trong `app.json` (mặc định `http://localhost:8080`, dùng được nhờ `adb reverse`). Chạy trên iPhone hoặc máy khác mạng thì đổi sang IP LAN hoặc domain HTTPS.

iOS: cần macOS + Xcode (`expo prebuild --platform ios`) hoặc EAS Build; bundle id `vn.hkshop.mobile`.

## Ghi chú

- Kiểm tra kiểu: `pnpm --filter @san/native typecheck`.
- Các khối "Gợi ý hôm nay", "Thường được mua cùng", "Phụ kiện đi kèm" gọi API gợi ý sản phẩm (`/recommendations/*`, `/products/{id}/recommendations`); backend chưa có thì các khối này tự ẩn.
- Trợ lý AI cần `GEMINI_API_KEY` ở marketplace-service; chưa có thì app báo "chưa được cấu hình".
- VNPay mở trong màn `vnpay-gateway` (WebView nhúng, `react-native-webview`), không dùng trình duyệt rời: màn này bắt đường dẫn VNPay trả về (`…/thanh-toan/ket-qua?vnp_…`) rồi chuyển sang `/payment-result`, nên thanh toán được ghi nhận ngay bằng phiên của app.

## Việc còn lại (rà soát 05/12/2026)

App viết xong 03/12 và đã ghép `main` ngày 04/12, nên backend và web trong nhánh là bản mới. Nhưng nhiều tính năng web có từ trước (Flash Sale từ 05/11, banner/voucher/thương hiệu từ 01/12) chưa có màn hình trên app. Cách kiểm lại: tìm mọi chỗ gọi `${API.…}/…` trong `apps/web/src` và `apps/native/src`, so hai danh sách đường dẫn API.

### 1. Sai lệch khi một người dùng cả app và web (làm trước)

- **Flash Sale**: máy chủ áp giá Flash ở giỏ và đặt hàng, nhưng trang sản phẩm của app hiện giá thường; trang chủ không có khối Flash Sale. Theo web: `components/catalog/flash-strip.tsx` (`effectivePrice`), `components/home/home-flash-sale.tsx` (`GET /flash-sales/slots`, `/flash-sales`). Kiểu dữ liệu đã có trong `lib/catalog-types.ts` (`ProductDetail.flashSale`).
- **Banner trang chủ** đang viết cứng (`features/shopping/home-art.ts`, `HERO_BANNERS`): phải lấy `GET /banners` như web (`hooks/use-banners.ts`), ảnh đóng gói chỉ dùng khi chưa có banner (tài liệu `docs/phan-tich/18-quyet-dinh-tu-quyet-noi-dung.md`). Khối trang chủ do admin xếp: `GET /home-sections` (`pages/home.tsx`).
- **Thông số sản phẩm**: `features/shopping/product-parts.tsx` chỉ đọc từ mô tả; phải dùng `product.specs` trước, mô tả là dự phòng (web: `pages/catalog/product.tsx`, dòng `product.specs.length ? … : descriptionSpecs(…)`).
- **Hồ sơ**: màn `account/profile.tsx` ghi "Email không đổi được", web đã cho đổi (`POST /me/email`, `/me/email/confirm`) và đổi ảnh đại diện (`POST /uploads/avatar`).
- **Link thông báo** chưa đổi được sang màn app (`features/notifications/web-link.ts`): `/kenh-nguoi-ban/flash-sale`, `/tai-khoan/kho-voucher`, `/cong-tac-vien/*`, `/trang/*`.
- Lệnh GET chưa có thời hạn chờ (web: `GET_TIMEOUT_MS = 30_000` trong `apps/web/src/lib/api.ts`).

### 2. Tính năng web có, app chưa có

- **Người mua**: lọc hãng (nhiều hãng `brand=a,b`), thông số, mức giá của danh mục (`GET /products/filters`); bộ lọc tìm kiếm (nơi bán, mới/cũ, còn hàng, shop chính hãng) và câu "đang hiện kết quả cho …" khi sửa lỗi chính tả; "Người bán khác" (`/products/{id}/sellers`); shop tạm nghỉ, miễn phí ship trên trang sản phẩm; trang shop theo khối (`/shops/{id}/sections`); Gian hàng chính hãng (`GET /shops`); kho voucher (`/me/vouchers`), voucher sàn (`/vouchers/platform`); Mua lại (`POST /cart/reorder`); trang nội dung (`/pages/{slug}`); khu cộng tác viên (`/affiliates/me/*`).
- **Người bán**: cài đặt bán hàng (tạm nghỉ, miễn phí ship, trả lời tự động), trang shop, Flash Sale, tiếp thị liên kết, thao tác hàng loạt và xuất file, tổng quan (`/shops/me/reports/overview`).
- **Quản trị**: thương hiệu, kiểm duyệt sản phẩm và đánh giá, trang chủ, banner, trang nội dung, thông tin sàn, thông báo chung, Flash Sale và phòng theo dõi, lý do, duyệt cộng tác viên, sức khỏe hệ thống, trợ lý AI, cấu hình approval, hủy đơn và báo sự cố, trả hàng thất lạc, gắn nhãn chính hãng. Quản trị có thể để trên web; nếu vậy ghi rõ trong tài liệu, không để nút chết.

### 3. Link email mở thẳng vào app (Android App Links)

Hiện link trong email (đơn hàng, trả hàng…) mở bằng trình duyệt, người đang dùng app phải đăng nhập lại web. Cách làm:

1. **Khóa ký APK cố định** cho bản phát hành (keystore riêng, không commit). Lấy vân tay SHA-256: `cd android && ./gradlew signingReport` hoặc `keytool -list -v -keystore <file>`.
2. **Web phục vụ** `https://hktech.space/.well-known/assetlinks.json` (đặt ở `apps/web/public/.well-known/assetlinks.json`), `Content-Type: application/json`, không chuyển hướng:
   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "vn.hkshop.mobile",
         "sha256_cert_fingerprints": ["<VÂN TAY SHA-256>"]
       }
     }
   ]
   ```
   Kiểm nginx trong `apps/web/Dockerfile` có trả thư mục bắt đầu bằng dấu chấm. Sau đó build image web và deploy lại.
3. **app.json** thêm `android.intentFilters`: `action: VIEW`, `autoVerify: true`, `data` gồm `scheme: https`, `host: hktech.space` và các `pathPrefix` cần mở trong app (`/tai-khoan`, `/san-pham`, `/shop`, `/tin-nhan`, `/gio-hang`, `/kenh-nguoi-ban`, `/quan-tri`). Không đưa `/thanh-toan` vào.
4. **Đổi đường dẫn web sang màn app**: thêm `src/app/+native-intent.tsx` (expo-router, hàm `redirectSystemPath`) dùng lại `webLinkToRoute` ở `features/notifications/web-link.ts` (bổ sung bảng cho đủ); không khớp thì về trang chủ.
5. **Link cộng tác viên `?aff=`**: khi link sản phẩm/shop mở vào app thì app phải ghi lượt bấm và gửi `affiliateClickIds` lúc đặt hàng như web (`apps/web/src/lib/affiliate-link.ts`), nếu không đơn sẽ mất hoa hồng của CTV.
6. Thử: `adb shell pm get-app-links vn.hkshop.mobile` (phải `verified`), `adb shell am start -a android.intent.action.VIEW -d https://hktech.space/tai-khoan/don-mua`.

iPhone (Universal Links) cần tài khoản Apple Developer, chưa làm.
