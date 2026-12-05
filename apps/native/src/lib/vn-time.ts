/**
 * Ngày giờ nhập bằng ô chữ theo giờ Việt Nam (UTC+7 cố định), vì app chưa có bộ chọn ngày. Dùng chung cho
 * Kênh người bán và khu quản trị: ô ngày giờ dạng "DD/MM/YYYY HH:mm" (cách viết quen của người Việt),
 * ngày gửi API dạng "YYYY-MM-DD".
 */
const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO (UTC) → "DD/MM/YYYY HH:mm" theo giờ Việt Nam, để nhập trong ô chữ */
export function isoToVnText(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "DD/MM/YYYY HH:mm" (giờ Việt Nam) → ISO (UTC); sai dạng hoặc ngày không có thật thì null */
export function vnTextToIso(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi) - VN_OFFSET_MS;
  const check = new Date(ms + VN_OFFSET_MS);
  if (check.getUTCDate() !== d) return null;
  return new Date(ms).toISOString();
}

/** Bây giờ làm tròn lên phút sau, cộng thêm số phút, dạng chữ giờ Việt Nam */
export function nowVnText(addMinutes = 0): string {
  const ms = Math.ceil(Date.now() / 60_000) * 60_000 + addMinutes * 60_000;
  return isoToVnText(new Date(ms));
}

/** Thời gian còn lại tới một mốc: "3 giờ", "2 ngày" */
export function timeLeft(iso: string): string {
  const minutes = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 60000));
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}

// ----- Ngày (không giờ) gửi API: "YYYY-MM-DD" theo giờ Việt Nam, tính bằng UTC để không lệch múi giờ máy -----

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Hôm nay theo giờ Việt Nam (YYYY-MM-DD) */
export const vnToday = () => new Date(Date.now() + VN_OFFSET_MS).toISOString().slice(0, 10);

/** Cộng/trừ số ngày của một ngày YYYY-MM-DD */
export const addDays = (d: string, n: number) =>
  new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10);

/** Số ngày của khoảng, gồm cả hai đầu */
export const rangeDays = (from: string, to: string) =>
  Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1;

/** "2026-10-05" → "05/10/2026" */
export const fullDayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** "2026-10-05" → "05/10" */
export const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** "05/10/2026" → "2026-10-05" (null khi sai dạng hoặc ngày không có thật) */
export function parseDay(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const d = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return Number.isNaN(toMs(d)) || new Date(toMs(d)).toISOString().slice(0, 10) !== d ? null : d;
}

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const vnDayNumber = (t: number) => Math.floor((t + VN_OFFSET_MS) / DAY_MS);

/** Khung Flash Sale, như flashDayLabel của web: "Hôm nay", "Ngày mai" hoặc "Thứ bảy, 28/11" */
export function flashDayLabel(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  const diff = vnDayNumber(t) - vnDayNumber(now);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Ngày mai';
  const d = new Date(t + VN_OFFSET_MS);
  return `${WEEKDAYS[d.getUTCDay()]}, ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
}

/** "12:00 – 15:00" theo giờ Việt Nam; không có giờ kết thúc thì "12:00" */
export function flashRange(s: { startAt: string; endAt?: string }): string {
  const hm = (iso: string) => {
    const d = new Date(Date.parse(iso) + VN_OFFSET_MS);
    return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };
  return [s.startAt, s.endAt]
    .filter((x): x is string => !!x)
    .map(hm)
    .join(' – ');
}
