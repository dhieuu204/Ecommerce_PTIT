import assert from 'node:assert/strict';
import { it } from 'node:test';
import { priceRangeLabel } from './price-range.ts';

it('nhãn mức giá lọc nhanh đọc tự nhiên', () => {
  assert.equal(priceRangeLabel({ max: 5_000_000 }), 'Dưới 5 triệu');
  assert.equal(priceRangeLabel({ min: 5_000_000, max: 10_000_000 }), '5–10 triệu');
  assert.equal(priceRangeLabel({ min: 1_500_000, max: 2_000_000 }), '1,5–2 triệu');
  assert.equal(priceRangeLabel({ min: 30_000_000 }), 'Trên 30 triệu');
  assert.equal(priceRangeLabel({ max: 300_000 }), 'Dưới 300 nghìn');
  assert.equal(priceRangeLabel({ min: 300_000, max: 500_000 }), '300–500 nghìn');
  assert.equal(priceRangeLabel({ min: 500_000, max: 1_000_000 }), '500 nghìn–1 triệu');
  assert.equal(priceRangeLabel({ min: 0, max: 99_500 }), '0đ–99.500đ');
  assert.equal(priceRangeLabel({}), 'Mọi giá');
});
