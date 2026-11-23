/** Từ khóa tìm gần đây, chỉ lưu trên trình duyệt này (SRC-02) */
const KEY = 'hk.recent-searches';
const MAX_RECENT = 6;

export function readRecentSearches(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function write(list: string[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    // Trình duyệt chặn lưu trữ: bỏ qua, ô tìm vẫn dùng được
  }
}

/** Thêm từ khóa lên đầu, trùng (không phân biệt hoa thường) thì đưa lên; trả danh sách mới */
export function pushRecentSearch(q: string): string[] {
  const value = q.trim();
  const next = [
    value,
    ...readRecentSearches().filter((x) => x.toLowerCase() !== value.toLowerCase()),
  ].slice(0, MAX_RECENT);
  write(next);
  return next;
}

export function clearRecentSearches(): void {
  write([]);
}
