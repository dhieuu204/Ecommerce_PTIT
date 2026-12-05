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
- Các khối "Gợi ý hôm nay", "Thường được mua cùng", "Phụ kiện đi kèm" gọi API gợi ý sản phẩm (`/recommendations/*`, `/products/{id}/recommendations`). marketplace-service hiện **không có** các API này (web cũng không gọi), nên ba khối luôn ẩn; khi backend có thì tự hiện.
- Không có đăng nhập Google (chỉ email + mật khẩu), cố ý giống bản Capacitor.
- Trang chủ dựng theo các khối admin xếp (`GET /home-sections`) và banner admin đặt (`GET /banners`, chưa có thì dùng ảnh đóng gói), xem `features/shopping/home-sections.tsx`. Có đủ các loại khối của web, kể cả shop nổi bật và sản phẩm tiêu điểm (`features/shopping/home-featured.tsx`).
- Link của sàn (thông báo, banner, khối ảnh, khối chữ) đổi sang màn hình app ở `lib/site-link.ts`; link app chưa có màn hình thì không mở gì. Id trong link chỉ nhận chữ, số, `_`, `-`.
- Trợ lý AI cần `GEMINI_API_KEY` ở marketplace-service; chưa có thì app báo "chưa được cấu hình".
- VNPay mở trong màn `vnpay-gateway` (WebView nhúng, `react-native-webview`), không dùng trình duyệt rời: màn này bắt đường dẫn VNPay trả về (`…/thanh-toan/ket-qua?vnp_…`) rồi chuyển sang `/payment-result`, nên thanh toán được ghi nhận ngay bằng phiên của app.

## Việc còn lại (rà soát 05/12/2026)

App viết xong 03/12 và đã ghép `main` ngày 04/12, nên backend và web trong nhánh là bản mới. Nhưng nhiều tính năng web có từ trước (Flash Sale từ 05/11, banner/voucher/thương hiệu từ 01/12) chưa có màn hình trên app. Cách kiểm lại: tìm mọi chỗ gọi `${API.…}/…` trong `apps/web/src` và `apps/native/src`, so hai danh sách đường dẫn API.

### 1. Sai lệch khi một người dùng cả app và web: đã sửa (05/12/2026)

Flash Sale (giá Flash trên thẻ và trang sản phẩm, dải đếm ngược, khối trang chủ, nhãn ở giỏ và đặt hàng: `features/shopping/flash.tsx`), banner và khối trang chủ theo admin, thông số lấy `product.specs` trước, đổi email và ảnh đại diện ở Hồ sơ, GET chờ tối đa 30 giây, ảnh bằng chứng khi báo cáo vi phạm, ảnh bìa gian hàng, nhãn "Chính hãng" chỉ hiện với shop được sàn gắn.

Link thông báo `/kenh-nguoi-ban/flash-sale`, `/kenh-nguoi-ban/trang-shop`, `/kenh-nguoi-ban/tiep-thi-lien-ket`, `/kenh-nguoi-ban/cai-dat-ban-hang` đã mở đúng màn app (`lib/site-link.ts`).

### 2. Tính năng web có, app chưa có

- **Người mua: đã làm (05/12/2026)**: lọc hãng (nhiều hãng), thông số, mức giá của danh mục (`GET /products/filters`, `features/shopping/browse.tsx`); bộ lọc tìm kiếm (nơi bán, mới/cũ, còn hàng, shop chính hãng), câu "đang hiện kết quả cho …", "Shop liên quan"; "Người bán khác" (`other-sellers.tsx`); shop tạm nghỉ (chặn mua), miễn phí ship, nhãn chính hãng (`shop-policy.tsx`); trang shop có tab Trang chủ theo khối shop xếp, lọc nhóm hàng/danh mục, ảnh bìa (`shop-home.tsx`); Gian hàng (`app/shops.tsx`, khối gian hàng ở trang chủ); kho voucher (`app/account/vouchers.tsx`), nút "Lưu" vào kho thật (trước đây chỉ chép mã), "Lưu và dùng" ở bước đặt hàng, khối mã giảm giá trang chủ (`features/shopping/vouchers.tsx`); Mua lại (`features/account/reorder.tsx`); trang nội dung `/trang/*` (`app/page/[slug].tsx`, link điều khoản ở Đăng ký và Mở shop); phí sàn ở form mở shop lấy từ cấu hình thay vì ghi cứng 5%.
- **Cộng tác viên: đã làm (05/12/2026)**: đăng ký, chờ duyệt, nộp lại (`app/affiliate-apply.tsx`); khu `app/affiliate/` gồm hiệu quả tiếp thị, sản phẩm có hoa hồng (sao chép link sản phẩm/shop), đơn qua link, ví và rút tiền, hồ sơ (đổi tài khoản nhận tiền); dải báo khi bị khóa; nút "Lấy link tiếp thị" ở trang sản phẩm và shop; mở `/product/<id>?aff=` hoặc `/shop/<id>?aff=` thì ghi lượt bấm, mã lượt bấm lưu trên máy (`lib/affiliate-link.ts`, tối đa 20 như máy chủ) và gửi kèm khi đặt hàng. Phần ví 3 ngăn dùng chung với Kênh người bán (`features/finance/wallet-parts.tsx`), form tài khoản ngân hàng dùng chung với Mở shop (`features/account/bank-account-fields.tsx`).
- **Người bán: đã làm (05/12/2026)**: tổng quan theo `/shops/me/reports/overview` (việc cần làm, doanh số, dải tạm nghỉ: `features/seller/overview.tsx`); cài đặt bán hàng: tạm nghỉ, miễn phí ship, trả lời tự động (`app/seller/sales-settings.tsx`); tiếp thị liên kết: đặt/tắt hoa hồng nhiều sản phẩm, đơn qua CTV (`app/seller/affiliate.tsx`); trang shop: dựng bố cục bằng khối và nhóm hàng (`app/seller/shop-page.tsx`, bộ chọn sản phẩm `features/seller/product-picker.tsx`); Flash Sale: chọn khung, thêm/sửa/bỏ sản phẩm (`app/seller/flash-sales.tsx`); ghim sản phẩm lên trang shop; thao tác hàng loạt: bán lại, ẩn, ghim, thêm vào nhóm, tăng giảm giá nhiều sản phẩm, xác nhận nhiều đơn (`features/seller/bulk.tsx`).
- **Xuất Excel đơn hàng và sản phẩm: đã làm (05/12/2026)**: nút ở góc phải màn Đơn hàng (chọn ngày, trạng thái) và màn Sản phẩm (xuất mọi sản phẩm), chọn khoảng ngày (gõ DD/MM/YYYY) và trạng thái; app tải file (`apiBytes` trong `lib/api.ts`), ghi vào thư mục đệm rồi mở bảng chia sẻ của máy để lưu hoặc gửi (`lib/download.ts`). Dùng hai gói `expo-file-system`, `expo-sharing` (chủ đồ án đồng ý 05/12/2026); đây là gói có mã native nên **phải build lại APK** (`expo prebuild` rồi `gradlew assembleDebug` như mục Chạy trên điện thoại), chỉ chạy Metro thì app báo thiếu module.
- **Quản trị: để trên web (quyết định 05/12/2026)**. Khu quản trị của app chỉ giữ các màn đã có; các việc sau làm trên web (`/quan-tri`), app không hiện nút cho chúng: thương hiệu, kiểm duyệt sản phẩm và đánh giá, trang chủ, banner, trang nội dung, thông tin sàn, thông báo chung, Flash Sale và phòng theo dõi, lý do, duyệt cộng tác viên, sức khỏe hệ thống, trợ lý AI, cấu hình approval, hủy đơn và báo sự cố, trả hàng thất lạc, gắn nhãn chính hãng. Link thông báo tới các trang này trong app chỉ đánh dấu đã đọc.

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
4. **Đổi đường dẫn web sang màn app**: `src/app/+native-intent.tsx` đã có (05/12/2026), hiện chỉ lọc deep link `hkshop://` bằng `safeAppPath` (đoạn đường dẫn lạ như `..`, `%2F` thì về trang chủ, vì tham số màn hình được ghép vào đường dẫn API). Khi bật App Links thì thêm bước đổi link `https://hktech.space/...` bằng `webLinkToRoute` ở `lib/site-link.ts` trước khi lọc; không khớp thì về trang chủ.
5. **Link cộng tác viên `?aff=`**: app đã ghi lượt bấm khi màn sản phẩm/shop có `aff` và `webLinkToRoute` giữ lại `aff`, nên chỉ cần `+native-intent.tsx` dùng `webLinkToRoute` là đơn qua link mở trong app vẫn tính hoa hồng.
6. Thử: `adb shell pm get-app-links vn.hkshop.mobile` (phải `verified`), `adb shell am start -a android.intent.action.VIEW -d https://hktech.space/tai-khoan/don-mua`.

iPhone (Universal Links) cần tài khoản Apple Developer, chưa làm.
