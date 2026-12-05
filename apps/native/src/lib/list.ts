/** Bản sao danh sách sau khi đổi chỗ phần tử thứ `i` với phần tử kề trên (-1) hoặc dưới (1); dùng cho nút xếp lên/xuống */
export function moveItem<T>(list: readonly T[], i: number, by: -1 | 1): T[] {
  const next = [...list];
  const j = i + by;
  if (j < 0 || j >= next.length) return next;
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}
