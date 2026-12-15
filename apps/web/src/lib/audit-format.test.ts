import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditValue, fieldLabel } from './audit-format.ts';

const fmt = {
  date: (iso: string) => `ngày(${iso.slice(0, 10)})`,
  permission: (p: string) => `quyền ${p}`,
};

test('tên trường tiếng Việt; trường lạ giữ mã gốc', () => {
  assert.equal(fieldLabel('value'), 'Giá trị');
  assert.equal(fieldLabel('suspended'), 'Đình chỉ');
  assert.equal(fieldLabel('schedules'), 'Khung giờ');
  assert.equal(fieldLabel('lạ'), 'lạ');
});

test('giá trị: có/không, trạng thái, tiền, ngày giờ, danh sách', () => {
  assert.equal(auditValue('hidden', true, fmt), 'Có');
  assert.equal(auditValue('official', false, fmt), 'Không');
  assert.equal(auditValue('status', 'LOCKED', fmt), 'Bị khóa');
  assert.equal(auditValue('paymentStatus', 'UNPAID', fmt), 'Chưa thanh toán');
  assert.equal(auditValue('amount', 1_500_000, fmt), '1.500.000đ');
  assert.equal(auditValue('quantity', 1500, fmt), '1500');
  assert.equal(auditValue('discountType', 'PERCENT', fmt), 'Giảm theo %');
  assert.equal(auditValue('startAt', '2026-12-15T02:00:00.000Z', fmt), 'ngày(2026-12-15)');
  assert.equal(auditValue('items', ['Hết hàng', 'Khác'], fmt), 'Hết hàng, Khác');
  assert.equal(auditValue('items', [], fmt), '(trống)');
  assert.equal(auditValue('permissions', ['SYSTEM'], fmt), 'quyền SYSTEM');
  assert.equal(auditValue('permissions', [], fmt), '(không có)');
  assert.equal(auditValue('note', null, fmt), '—');
  assert.equal(auditValue('schedules', [{ h: 9 }], fmt), '[{"h":9}]');
});
