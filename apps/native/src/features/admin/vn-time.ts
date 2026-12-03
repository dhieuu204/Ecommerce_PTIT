/**
 * Ô ngày giờ dạng chữ "YYYY-MM-DD HH:mm" theo giờ Việt Nam (UTC+7 cố định), vì app chưa có bộ chọn ngày.
 * Giống voucher-utils.ts của web (datetime-local) nhưng dùng dấu cách thay chữ T.
 */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** ISO (UTC) → "YYYY-MM-DD HH:mm" giờ Việt Nam */
export function isoToVnInput(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

/** "YYYY-MM-DD HH:mm" (giờ Việt Nam) → ISO (UTC); sai dạng thì null */
export function vnInputToIso(value: string): string | null {
  const v = value.trim().replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Bây giờ làm tròn lên phút sau (cộng thêm addMinutes), giờ Việt Nam */
export function nowVnInput(addMinutes = 0): string {
  const ms = Math.ceil(Date.now() / 60_000) * 60_000 + addMinutes * 60_000;
  return isoToVnInput(new Date(ms));
}

/** "YYYY-MM-DD" của hôm nay theo giờ Việt Nam (cho bộ lọc ngày) */
export function todayVn(addDays = 0): string {
  return isoToVnInput(new Date(Date.now() + addDays * 86_400_000)).slice(0, 10);
}
