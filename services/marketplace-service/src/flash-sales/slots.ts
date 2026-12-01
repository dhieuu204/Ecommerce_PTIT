/**
 * Khung giờ Flash Sale (FLS-01, FLS-04): giờ bắt đầu mỗi ngày theo giờ Việt Nam do admin đặt (chưa đặt thì theo
 * FLASH_SALE_HOURS), đổi giờ thì áp từ một ngày cụ thể. Mỗi khung kéo tới giờ bắt đầu của khung sau, khung cuối ngày kéo tới khung đầu của ngày hôm sau. Một khung
 * được nhận diện bằng thời điểm bắt đầu. Việt Nam không đổi giờ theo mùa nên lệch UTC cố định +7.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VN_OFFSET = 7 * HOUR;

export interface Slot {
  startAt: Date;
  endAt: Date;
}

/** Các giờ bắt đầu của ngày (0h giờ Việt Nam của ngày đó, tính bằng UTC) */
export type HoursOf = (dayStart: number) => number[];
/** Giờ cố định mọi ngày, hoặc theo từng ngày */
export type Hours = number[] | HoursOf;

const hoursOf = (hours: Hours): HoursOf => (typeof hours === 'function' ? hours : () => hours);

/** Ngày giờ Việt Nam (YYYY-MM-DD) của một thời điểm */
export const vnDate = (t: number) => new Date(t + VN_OFFSET).toISOString().slice(0, 10);

/** "0,9,12" → [0, 9, 12]: giờ hợp lệ 0–23, bỏ trùng, sắp tăng dần. Chuỗi hỏng thì báo lỗi lúc khởi động */
export function parseHours(raw: string): number[] {
  const hours = [
    ...new Set(
      raw
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
        .map(Number),
    ),
  ].sort((a, b) => a - b);
  if (!hours.length || hours.some((h) => !Number.isInteger(h) || h < 0 || h > 23)) {
    throw new Error(
      `FLASH_SALE_HOURS không hợp lệ: "${raw}" (cần các giờ 0–23, cách nhau dấu phẩy)`,
    );
  }
  return hours;
}

/** 0h giờ Việt Nam của ngày chứa `t` (tính bằng UTC) */
export function vnDayStart(t: number): number {
  return Math.floor((t + VN_OFFSET) / DAY) * DAY - VN_OFFSET;
}

/** Các khung của ngày (giờ Việt Nam) bắt đầu lúc `dayStart` */
function dayslots(dayStart: number, hours: HoursOf): Slot[] {
  const today = hours(dayStart);
  return today.map((h, i) => ({
    startAt: new Date(dayStart + h * HOUR),
    endAt: new Date(
      i + 1 < today.length
        ? dayStart + today[i + 1]! * HOUR
        : dayStart + DAY + hours(dayStart + DAY)[0]! * HOUR,
    ),
  }));
}

/** Mọi khung có phần nằm trong [from, to), theo thứ tự thời gian */
export function slotsBetween(from: Date, to: Date, hours: Hours): Slot[] {
  const out: Slot[] = [];
  // Lùi một ngày: khung cuối hôm trước có thể kéo sang hôm nay
  for (let d = vnDayStart(from.getTime()) - DAY; d < to.getTime(); d += DAY) {
    for (const s of dayslots(d, hoursOf(hours))) {
      if (s.endAt > from && s.startAt < to) out.push(s);
    }
  }
  return out;
}

/** Khung đang chạy lúc `now`: các khung nối liền nhau nên lúc nào cũng có đúng một khung */
export function slotAt(now: Date, hours: Hours): Slot {
  return slotsBetween(now, new Date(now.getTime() + 1), hours)[0]!;
}

/** Khung bắt đầu đúng lúc `startAt`; không phải giờ bắt đầu của khung nào thì null */
export function slotStarting(startAt: Date, hours: Hours): Slot | null {
  const t = startAt.getTime();
  return dayslots(vnDayStart(t), hoursOf(hours)).find((s) => s.startAt.getTime() === t) ?? null;
}

/** Khung đang chạy (nếu có) và các khung bắt đầu trong `days` ngày tới */
export function upcomingSlots(now: Date, hours: Hours, days: number): Slot[] {
  return slotsBetween(now, new Date(now.getTime() + days * DAY), hours);
}
