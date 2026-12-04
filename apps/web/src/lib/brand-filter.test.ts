import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readBrands, toggleBrand } from './brand-filter.ts';

it('readBrands: đọc danh sách hãng, bỏ ô trống và mã trùng', () => {
  assert.deepEqual(readBrands('samsung,xiaomi'), ['samsung', 'xiaomi']);
  assert.deepEqual(readBrands('samsung,,samsung'), ['samsung']);
  assert.deepEqual(readBrands(''), []);
  assert.deepEqual(readBrands(null), []);
});

it('toggleBrand: chọn Samsung rồi thêm Xiaomi thì giữ cả hai; bỏ dần tới hết thì bỏ tham số', () => {
  const one = toggleBrand(undefined, 'samsung');
  assert.equal(one, 'samsung');
  const two = toggleBrand(one, 'xiaomi');
  assert.equal(two, 'samsung,xiaomi');
  assert.equal(toggleBrand(two, 'samsung'), 'xiaomi');
  assert.equal(toggleBrand('xiaomi', 'xiaomi'), undefined);
});
