/**
 * Hiển thị theo giờ Việt Nam (API trả giờ UTC). Tự cộng 7 giờ thay vì dùng Intl theo múi giờ,
 * vì Hermes trên một số máy Android không hỗ trợ đủ tùy chọn timeZone.
 */
const pad = (n: number) => String(n).padStart(2, '0');
function vn(iso: string) {
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  return {
    day: pad(d.getUTCDate()),
    month: pad(d.getUTCMonth() + 1),
    year: d.getUTCFullYear(),
    hour: pad(d.getUTCHours()),
    minute: pad(d.getUTCMinutes()),
  };
}

export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return '';
  const t = vn(iso);
  return `${t.hour}:${t.minute} ${t.day}/${t.month}/${t.year}`;
};
export const formatDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const t = vn(iso);
  return `${t.day}/${t.month}/${t.year}`;
};

/** Số có dấu chấm ngăn cách hàng nghìn: 12.990.000 */
export const formatNumber = (n: number) =>
  `${n < 0 ? '-' : ''}${String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

/** Tiền VND: 12.990.000đ */
export const formatMoney = (vnd: number) => `${formatNumber(vnd)}đ`;

/** Tỉ lệ lưu theo phần vạn: 500 → "5%", 1250 → "12,5%" */
export const ratePercent = (x100: number) =>
  `${(x100 / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;

/** Chữ cái đầu của họ tên để làm ảnh đại diện: "Nguyễn Văn An" → "NA" */
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Số tài khoản chỉ hiện 4 số cuối: ****5667 */
export const maskAccount = (n: string) => `****${n.slice(-4)}`;

/** Thời gian đã trôi qua: "3 giờ", "2 ngày" */
export function elapsed(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}
