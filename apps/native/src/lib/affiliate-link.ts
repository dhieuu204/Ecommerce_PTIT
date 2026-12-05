/**
 * Link tiếp thị của cộng tác viên (P7, AFF-03), như apps/web/src/lib/affiliate-link.ts. Mở trang sản phẩm/shop có
 * `?aff=<mã CTV>` thì ghi một lượt bấm ở marketplace, giữ mã lượt bấm trên máy theo từng shop (lượt mới thay lượt
 * cũ), gửi kèm khi đặt hàng. Lượt bấm còn gắn với tài khoản nếu đang đăng nhập, nên mất dữ liệu trên máy cũng không
 * sao. Mã lượt bấm không phải bí mật; dùng expo-secure-store vì app đã có, không thêm thư viện lưu trữ.
 */
import * as SecureStore from 'expo-secure-store';
import { API, api } from './api';
import { SERVER_URL } from './config';

const STORE = 'hk.affiliate-clicks';
/** Khớp ArrayMaxSize của affiliateClickIds ở marketplace-service */
const MAX_CLICKS = 20;
/** Mã CTV: 8 chữ hoa và số, như AffiliateClickDto (máy chủ kiểm lại) */
const CODE = /^[A-Z0-9]{8}$/;

type Clicks = Record<string, { clickId: string; expiresAt: string }>;

async function read(): Promise<Clicks> {
  try {
    const raw = await SecureStore.getItemAsync(STORE);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Clicks) : {};
  } catch {
    return {};
  }
}

async function write(clicks: Clicks): Promise<void> {
  // Giữ các lượt còn hạn mới nhất, không quá giới hạn của máy chủ
  const kept = Object.entries(clicks)
    .sort(([, a], [, b]) => b.expiresAt.localeCompare(a.expiresAt))
    .slice(0, MAX_CLICKS);
  try {
    await SecureStore.setItemAsync(STORE, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // máy chặn lưu: lượt bấm vẫn gắn với tài khoản nếu đang đăng nhập
  }
}

/** Mã lượt bấm còn hạn, gửi kèm khi đặt hàng (bỏ luôn lượt đã hết hạn) */
export async function affiliateClickIds(): Promise<string[]> {
  const now = Date.now();
  const clicks = await read();
  const alive = Object.fromEntries(
    Object.entries(clicks).filter(([, c]) => new Date(c.expiresAt).getTime() > now),
  );
  if (Object.keys(alive).length !== Object.keys(clicks).length) await write(alive);
  return Object.values(alive)
    .map((c) => c.clickId)
    .slice(0, MAX_CLICKS);
}

/** Lượt vừa ghi (mã CTV + trang) → thời điểm, chặn ghi trùng trong vài giây */
const recent = new Map<string, number>();

/**
 * Ghi lượt bấm cho link vừa mở. Mã sai hoặc CTV không còn hoạt động thì bỏ qua lặng lẽ: trang vẫn mở bình
 * thường, người mua không thấy lỗi.
 */
export async function recordAffiliateClick(
  code: string,
  target: { productId: string } | { shopId: string },
): Promise<void> {
  code = code.trim().toUpperCase();
  if (!CODE.test(code)) return;
  const key = `${code}:${'productId' in target ? target.productId : target.shopId}`;
  const last = recent.get(key);
  if (last && Date.now() - last < 5000) return;
  recent.set(key, Date.now());
  try {
    const r = await api<{ clickId: string; shopId: string; expiresAt: string }>(
      `${API.market}/affiliate-clicks`,
      { method: 'POST', body: { code, ...target } },
    );
    await write({ ...(await read()), [r.shopId]: { clickId: r.clickId, expiresAt: r.expiresAt } });
  } catch {
    // link hết hiệu lực: không làm gì
  }
}

/** Link tiếp thị đầy đủ (địa chỉ web của sàn) để CTV sao chép */
export function affiliateLink(
  code: string,
  target: { productId: string } | { shopId: string },
): string {
  const path = 'productId' in target ? `/san-pham/${target.productId}` : `/shop/${target.shopId}`;
  return `${SERVER_URL}${path}?aff=${encodeURIComponent(code)}`;
}
