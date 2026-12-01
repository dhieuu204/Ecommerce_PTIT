import assert from 'node:assert/strict';
import { it } from 'node:test';
import { slugify } from './slug.ts';

it('slugify: bỏ dấu tiếng Việt, gạch nối, không thừa gạch ở hai đầu', () => {
  assert.equal(slugify('Điện thoại & Phụ kiện'), 'dien-thoai-phu-kien');
  assert.equal(slugify('  Trả hàng, hoàn tiền!  '), 'tra-hang-hoan-tien');
  assert.equal(slugify('Quy định người bán'), 'quy-dinh-nguoi-ban');
  assert.equal(slugify('***'), '');
  assert.ok(slugify('a '.repeat(100)).length <= 80);
  assert.match(slugify('x'.repeat(79) + ' y'), /^[a-z0-9]+(-[a-z0-9]+)*$/);
});
