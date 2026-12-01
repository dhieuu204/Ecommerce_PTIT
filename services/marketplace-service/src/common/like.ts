/** Chuỗi tìm "chứa" cho LIKE: thoát ký tự đặc biệt của LIKE, chữ thường. Dùng cùng f_unaccent(lower(cột)) */
export const containsPattern = (text: string) =>
  `%${text.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
