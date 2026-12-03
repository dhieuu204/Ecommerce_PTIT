# HK Shop: app native (`apps/native`)

App điện thoại viết bằng **React Native + Expo** (SDK 58, expo-router), có đủ 3 khu như web: mua hàng, Kênh người bán, quản trị. Gọi cùng API với web qua gateway (`/api/*`), dùng chung kiểu dữ liệu (`src/lib/*-types.ts` chép từ `apps/web/src/lib`).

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
