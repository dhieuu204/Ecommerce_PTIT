import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flashDayLabel, flashRange } from './flash-slots.ts';

const now = Date.parse('2026-12-01T23:30:00+07:00');

test('nhãn ngày theo giờ Việt Nam', () => {
  assert.equal(flashDayLabel('2026-12-01T21:00:00+07:00', now), 'Hôm nay');
  assert.equal(flashDayLabel('2026-12-02T00:00:00+07:00', now), 'Ngày mai');
  assert.match(flashDayLabel('2026-12-05T12:00:00+07:00', now), /05\/12/);
});

test('khung giờ có hoặc không có giờ kết thúc', () => {
  const slot = { startAt: '2026-12-05T05:00:00.000Z', endAt: '2026-12-05T08:00:00.000Z' };
  assert.equal(flashRange(slot), '12:00 – 15:00');
  assert.equal(flashRange({ startAt: slot.startAt }), '12:00');
});
