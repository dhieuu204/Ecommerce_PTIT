import assert from 'node:assert/strict';
import { it } from 'node:test';
import { validateReasonRows } from './reason-rules.ts';

it('lý do quá ngắn, tên "Khác", trùng chữ: báo đúng dòng (Test 3, QT-14)', () => {
  const e = validateReasonRows(
    [
      { label: 'Sai' },
      { label: 'Khác' },
      { label: 'Muốn đổi địa chỉ nhận hàng' },
      { label: '  muốn đổi địa chỉ nhận hàng ' },
      { label: 'Đặt nhầm số lượng' },
    ],
    false,
  );
  assert.deepEqual(e, {
    'items.0.label': 'Lý do dài từ 5 đến 100 ký tự.',
    'items.1.label': 'Lựa chọn "Khác" đã có sẵn.',
    'items.3.label': 'Lý do này bị trùng.',
  });
});

it('nhóm trả hàng: phải chọn loại lỗi', () => {
  const e = validateReasonRows(
    [
      { label: 'Hàng đã qua sử dụng', kind: '' },
      { label: 'Không đúng mô tả', kind: 'SELLER_FAULT' },
    ],
    true,
  );
  assert.deepEqual(e, { 'items.0.kind': 'Chọn lỗi của hàng hoặc lỗi của shop.' });
});

it('danh sách hợp lệ thì không có lỗi', () => {
  assert.deepEqual(validateReasonRows([{ label: 'Đặt nhầm số lượng' }], false), {});
});
