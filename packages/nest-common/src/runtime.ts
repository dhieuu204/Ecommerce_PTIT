/**
 * Bản production không được âm thầm chạy mô phỏng (cổng thanh toán, vận chuyển) hay dùng mật khẩu mặc định: thiếu
 * khóa thì service dừng ngay lúc khởi động, Kubernetes giữ bản cũ đang chạy. Chạy thử bằng image production trên
 * máy (`pnpm app:up`) thì đặt ALLOW_SIMULATION=true.
 */
export function assertRealInProduction(
  what: string,
  configured: boolean,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (configured || env.NODE_ENV !== 'production' || env.ALLOW_SIMULATION === 'true') return;
  throw new Error(
    `Thiếu ${what}: bản production không chạy mô phỏng. Đặt đủ khóa, hoặc ALLOW_SIMULATION=true nếu cố ý chạy thử.`,
  );
}

/** Tài liệu API: mặc định mở khi dev, tắt ở production; SWAGGER_ENABLED=true/false để đổi */
export function swaggerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SWAGGER_ENABLED === 'true') return true;
  if (env.SWAGGER_ENABLED === 'false') return false;
  return env.NODE_ENV !== 'production';
}

/** Mã lỗi PostgreSQL: hai giao dịch khóa chéo nhau, một bên bị hủy; chạy lại là được */
const DEADLOCK = '40P01';

/** Chạy lại khi PostgreSQL báo deadlock (tối đa `tries` lần), lỗi khác ném ra ngay */
export async function retryOnDeadlock<T>(
  run: () => Promise<T>,
  tries = 4,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (e) {
      if ((e as { code?: string }).code !== DEADLOCK || i >= tries) throw e;
      // Chờ lệch nhau để hai bản service không đụng lại đúng lúc
      await wait(i * 100 + Math.random() * 200);
    }
  }
}
