/**
 * Địa chỉ máy chủ (web của sàn, nơi Nginx/Ingress chuyển /api/* tới 4 service).
 * Mặc định http://localhost:8080: điện thoại cắm cáp hoặc máy ảo sau `pnpm --filter @san/native reverse`.
 * Đổi bằng biến EXPO_PUBLIC_SERVER_URL lúc chạy Metro/build, ví dụ EXPO_PUBLIC_SERVER_URL=http://192.168.1.10:8080.
 */
import Constants from 'expo-constants';

const fromExtra = (Constants.expoConfig?.extra as { serverUrl?: string } | undefined)?.serverUrl;

export const SERVER_URL = (
  process.env.EXPO_PUBLIC_SERVER_URL ??
  fromExtra ??
  'http://localhost:8080'
).replace(/\/+$/, '');

const serverHost = (() => {
  const m = /^https?:\/\/([^/:]+)/.exec(SERVER_URL);
  return m?.[1] ?? 'localhost';
})();

/**
 * Ảnh trong database lưu đường dẫn đầy đủ (ví dụ http://localhost:9000/san-public/...). Khi app trỏ tới máy chủ
 * khác localhost (IP LAN) thì đổi tên máy trong đường dẫn ảnh cho khớp, để ảnh vẫn hiện.
 */
export function mediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/')) return SERVER_URL + url;
  if (serverHost !== 'localhost')
    return url.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/, `$1${serverHost}`);
  return url;
}
