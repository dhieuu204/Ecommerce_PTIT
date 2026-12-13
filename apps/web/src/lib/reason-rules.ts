/**
 * Kiểm danh sách lý do trước khi gửi (Quản trị › Danh sách lý do), cùng luật và cùng câu với marketplace-service
 * (reasons.service.ts, dto). Trước đây sai thì chỉ làm mờ nút Lưu, không nói sai ở đâu (Test 3, QT-14).
 * Trả lỗi theo ô: `items.<thứ tự>.label` / `items.<thứ tự>.kind`.
 */
export const REASON_LABEL_MIN = 1;
export const REASON_LABEL_MAX = 100;

export function validateReasonRows(
  rows: Array<{ label: string; kind?: string }>,
  needKind: boolean,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const label = r.label.trim();
    const key = label.toLocaleLowerCase('vi');
    if (key === 'khác') {
      // Hộp chọn lý do luôn có sẵn "Khác" để người dùng tự ghi (báo câu này trước câu "quá ngắn" cho dễ hiểu)
      errors[`items.${i}.label`] = 'Lựa chọn "Khác" đã có sẵn.';
    } else if (label.length < REASON_LABEL_MIN) {
      errors[`items.${i}.label`] = 'Vui lòng nhập lý do.';
    } else if (label.length > REASON_LABEL_MAX) {
      errors[`items.${i}.label`] = `Lý do tối đa ${REASON_LABEL_MAX} ký tự.`;
    } else if (seen.has(key)) {
      errors[`items.${i}.label`] = 'Lý do này bị trùng.';
    }
    seen.add(key);
    if (needKind && !r.kind) errors[`items.${i}.kind`] = 'Chọn lỗi của hàng hoặc lỗi của shop.';
  });
  return errors;
}
