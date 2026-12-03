/** Giờ hiển thị trong chat theo giờ Việt Nam (tự cộng 7 giờ, không dùng Intl theo múi giờ) */
const pad = (n: number) => String(n).padStart(2, '0');
const vn = (iso: string | Date) => new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
const dayKey = (iso: string | Date) => vn(iso).toISOString().slice(0, 10);

/** Giờ ngắn: hôm nay "14:05", ngày khác "12/10" */
export function chatTime(iso: string | null): string {
  if (!iso) return '';
  const d = vn(iso);
  return dayKey(iso) === dayKey(new Date())
    ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
    : `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
}

export const messageTime = (iso: string) => {
  const d = vn(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};

/** Dòng phân cách ngày: "Hôm nay", "12/10/2026" */
export function dayLabel(iso: string): string {
  if (dayKey(iso) === dayKey(new Date())) return 'Hôm nay';
  const d = vn(iso);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export const sameDay = (a: string, b: string) => dayKey(a) === dayKey(b);
