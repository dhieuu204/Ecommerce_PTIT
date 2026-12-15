import assert from 'node:assert/strict';
import { test } from 'node:test';
import { progressDone } from './order-progress.ts';

// Bước của đơn COD: Đặt hàng, Shop xác nhận, Đang giao, Đã giao, Hoàn tất
// Bước của đơn trả trước: Đặt hàng, Thanh toán, Shop xác nhận, Đang giao, Đã giao, Hoàn tất

test('đơn COD đang chờ duyệt: chỉ xong bước Đặt hàng, chưa tới Shop xác nhận', () => {
  assert.equal(progressDone('PENDING', true, false), 1);
});

test('đơn trả trước: chưa trả thì xong Đặt hàng; trả rồi (kể cả đang chờ duyệt) thì xong cả Thanh toán', () => {
  assert.equal(progressDone('PENDING', false, false), 1);
  assert.equal(progressDone('PENDING', false, true), 2);
  assert.equal(progressDone('TO_CONFIRM', false, true), 2);
});

test('chờ giao hàng (shop đã xác nhận, GHN chưa lấy): xong tới Shop xác nhận, chưa tới Đang giao', () => {
  assert.equal(progressDone('CONFIRMED', true, false), 2);
  assert.equal(progressDone('CONFIRMED', false, true), 3);
  assert.equal(progressDone('CANCEL_REQUESTED', true, false), 2);
});

test('đang giao, đã giao, hoàn tất', () => {
  assert.equal(progressDone('SHIPPING', true, false), 3);
  assert.equal(progressDone('DELIVERED', true, false), 4);
  assert.equal(progressDone('COMPLETED', true, false), 5);
  assert.equal(progressDone('COMPLETED', false, true), 6);
});

test('đơn hủy, hoàn hàng, sự cố: không hiện thanh', () => {
  for (const s of [
    'CANCELLED',
    'RETURNING',
    'RETURNED',
    'FAILED',
    'INCIDENT',
    'INCIDENT_RESOLVED',
  ]) {
    assert.equal(progressDone(s, true, false), null);
  }
});
