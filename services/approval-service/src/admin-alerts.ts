import type { EventBus, OutboxDb } from '@san/nest-common';
import { ADMIN_ALERT_CREATED, type AdminAlertCreatedPayload } from '@san/shared';

/**
 * Báo admin có việc chờ (tài liệu 26): ghi `admin_alert.created` trong cùng giao dịch tạo hồ sơ, user-service gửi
 * email cho admin đang hoạt động có bộ quyền tương ứng. Hồ sơ không tạo được thì không có thư.
 */
export function alertAdmins(
  events: EventBus,
  tx: OutboxDb,
  alert: AdminAlertCreatedPayload,
): Promise<void> {
  return events.publish(tx, ADMIN_ALERT_CREATED, alert);
}

export const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Giờ Việt Nam, ví dụ 14:05 06/12/2026 */
export function vnTime(d: Date): string {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}/${get('year')}`;
}
