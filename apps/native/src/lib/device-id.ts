/**
 * Mã thiết bị (P7, chống gian lận): mã ngẫu nhiên tạo lần đầu, lưu trong SecureStore, gửi kèm khi đặt hàng
 * (header X-Device-Id). Giống bản web: không chứa thông tin gì về máy hay người dùng.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY = 'hk-device-id';
let cached: string | null = null;

export async function getDeviceId(): Promise<string | null> {
  if (cached) return cached;
  try {
    let id = await SecureStore.getItemAsync(KEY);
    if (!id || !/^[a-z0-9-]{8,64}$/.test(id)) {
      id = Crypto.randomUUID();
      await SecureStore.setItemAsync(KEY, id);
    }
    cached = id;
    return id;
  } catch {
    return null;
  }
}
