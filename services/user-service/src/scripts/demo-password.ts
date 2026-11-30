import { DEMO_PASSWORD } from '@san/shared';

/**
 * Mật khẩu cho các tài khoản demo: lấy biến DEMO_PASSWORD nếu có. `demo12345` ghi công khai trong repo nên chỉ
 * dùng khi chạy trên máy dev; bản đưa lên Internet (NODE_ENV=production) bắt buộc đặt mật khẩu riêng, vì
 * admin@example.com có đủ 4 bộ quyền.
 */
export function resolveDemoPassword(env: NodeJS.ProcessEnv): string {
  const custom = env.DEMO_PASSWORD?.trim();
  if (custom && custom.length < 8) {
    throw new Error('DEMO_PASSWORD cần ít nhất 8 ký tự.');
  }
  if (env.NODE_ENV === 'production' && (!custom || custom === DEMO_PASSWORD)) {
    throw new Error(
      'Chưa đặt DEMO_PASSWORD riêng: không nạp tài khoản demo bằng mật khẩu công khai trên bản production.',
    );
  }
  return custom || DEMO_PASSWORD;
}
