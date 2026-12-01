import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  fillVariables,
  parseInline,
  parseRichText,
  RICH_TEXT_VARIABLES,
  safeHref,
  unknownVariables,
} from './rich-text.ts';

describe('safeHref', () => {
  it('nhận trang trong sàn, https, mailto, tel', () => {
    for (const h of ['/trang/gioi-thieu', 'https://a.vn/x', 'mailto:a@b.vn', 'tel:19001234']) {
      assert.equal(safeHref(h), h);
    }
  });

  it('chặn link nguy hiểm', () => {
    for (const h of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,x',
      '//ngoai.vn',
      '/\\ngoai.vn',
      'http://khong-an-toan.vn',
      'trang',
    ]) {
      assert.equal(safeHref(h), null, h);
    }
  });
});

describe('parseInline', () => {
  it('đậm, link và chữ thường', () => {
    assert.deepEqual(parseInline('Xem **kỹ** [điều khoản](/trang/a) nhé'), [
      { kind: 'text', text: 'Xem ' },
      { kind: 'bold', text: 'kỹ' },
      { kind: 'text', text: ' ' },
      { kind: 'link', text: 'điều khoản', href: '/trang/a' },
      { kind: 'text', text: ' nhé' },
    ]);
  });

  it('link không an toàn chỉ còn chữ', () => {
    assert.deepEqual(parseInline('[bấm](javascript:x) đi'), [{ kind: 'text', text: 'bấm đi' }]);
  });

  it('HTML hiện đúng như đã gõ, không thành thẻ', () => {
    assert.deepEqual(parseInline('<b>a</b>'), [{ kind: 'text', text: '<b>a</b>' }]);
  });
});

describe('parseRichText', () => {
  it('tiêu đề, đoạn, danh sách', () => {
    const blocks = parseRichText('# Một\nđoạn a\nđoạn b\n\nđoạn c\n- x\n- y\n1. m\n2. n\n### Nhỏ');
    assert.deepEqual(
      blocks.map((b) => b.kind),
      ['h2', 'p', 'p', 'ul', 'ol', 'h3'],
    );
    assert.equal(blocks[1]!.kind === 'p' && blocks[1]!.lines.length, 2);
    assert.equal(blocks[3]!.kind === 'ul' && blocks[3]!.items.length, 2);
  });

  it('nội dung trống ra danh sách rỗng', () => {
    assert.deepEqual(parseRichText(' \r\n \n'), []);
  });
});

describe('biến', () => {
  it('thay giá trị; chưa tải xong hiện "…"; sai tên giữ nguyên và báo ra', () => {
    assert.equal(fillVariables('Phí {{phi_san}}, {{ phi_san }}', { phi_san: '5%' }), 'Phí 5%, 5%');
    assert.equal(fillVariables('{{han_tra_hang}}', {}), '…');
    assert.equal(fillVariables('{{sai_ten}}', {}), '{{sai_ten}}');
    assert.deepEqual(unknownVariables('{{phi_san}} {{sai_ten}} {{Ten San}} {{sai_ten}}'), [
      'sai_ten',
      'Ten San',
    ]);
  });

  it('không nhầm thuộc tính có sẵn của object là biến', () => {
    assert.equal(fillVariables('{{constructor}}', {}), '{{constructor}}');
  });

  it('các trang mặc định của marketplace không có biến sai tên', () => {
    const file = new URL(
      '../../../../services/marketplace-service/src/pages/default-pages.ts',
      import.meta.url,
    );
    const source = readFileSync(file, 'utf8').replace(/^\/\*\*[\s\S]*?\*\//, '');
    assert.deepEqual(unknownVariables(source), []);
    assert.ok(source.includes('{{phi_san}}') && Object.keys(RICH_TEXT_VARIABLES).length > 0);
  });
});
