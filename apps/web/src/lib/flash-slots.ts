/** Chữ của khung giờ Flash Sale, giờ Việt Nam (dùng ở Kênh người bán và Quản trị) */
const VN = 'Asia/Ho_Chi_Minh';
const hhmm = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const weekday = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN,
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
});
const dayOf = (t: number) => Math.floor((t + 7 * 3_600_000) / 86_400_000);

/** "Hôm nay", "Ngày mai" hoặc "Thứ bảy, 28/11" */
export function flashDayLabel(iso: string, now = Date.now()) {
  const d = dayOf(Date.parse(iso)) - dayOf(now);
  if (d === 0) return 'Hôm nay';
  if (d === 1) return 'Ngày mai';
  const s = weekday.format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "12:00 – 15:00"; không có giờ kết thúc thì "12:00" */
export const flashRange = (s: { startAt: string; endAt?: string }) =>
  [s.startAt, s.endAt]
    .filter((x): x is string => !!x)
    .map((x) => hhmm.format(new Date(x)))
    .join(' – ');
