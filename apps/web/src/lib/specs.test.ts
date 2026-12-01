import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  customRows,
  descriptionSpecs,
  readSpecSelection,
  rowOfField,
  setField,
  specsToSend,
  suggestBrand,
  toggleSpec,
  withoutSpecs,
  writeSpecSelection,
  type SpecRow,
} from './specs.ts';

const TEXT = 'Mở đầu.\n\nThông số nổi bật:\n- RAM: 8 GB\n- Chip: A20: Pro\n\nBảo hành: 12 tháng';

it('đọc và bỏ khúc thông số trong mô tả, không đụng phần sau', () => {
  assert.deepEqual(descriptionSpecs(TEXT), [
    { label: 'RAM', value: '8 GB' },
    { label: 'Chip', value: 'A20: Pro' },
  ]);
  assert.equal(withoutSpecs(TEXT), 'Mở đầu.\n\nBảo hành: 12 tháng');
  assert.equal(withoutSpecs('Không có'), 'Không có');
});

it('bộ lọc trên đường dẫn: đọc an toàn, bật tắt, bỏ khi trống', () => {
  assert.deepEqual(readSpecSelection('{"ram":["8 GB"],"X Y":["a"],"b":"c","d":[]}'), {
    ram: ['8 GB'],
  });
  for (const bad of [null, '', 'x', '[]', 'null']) assert.deepEqual(readSpecSelection(bad), {});
  const one = toggleSpec({}, 'ram', '8 GB');
  const two = toggleSpec(one, 'ram', '12 GB');
  assert.deepEqual(two, { ram: ['8 GB', '12 GB'] });
  assert.deepEqual(toggleSpec(toggleSpec(two, 'ram', '8 GB'), 'ram', '12 GB'), {});
  assert.equal(writeSpecSelection({}), undefined);
  assert.equal(writeSpecSelection(one), '{"ram":["8 GB"]}');
});

const ram = { key: 'ram', label: 'RAM', filterable: true };
const pin = { key: 'pin', label: 'Pin', filterable: false };

it('đổi danh mục: ô trùng tên giữ giá trị, ô không còn trong mẫu thành dòng tự thêm', () => {
  const rows: SpecRow[] = [
    { id: '1', key: 'ram', label: 'RAM', value: '8 GB' },
    { id: '2', key: 'camera', label: 'Camera', value: '48 MP' },
    { id: '3', label: 'pin', value: '5000' },
  ];
  assert.equal(rowOfField(rows, pin)?.id, '3');
  assert.deepEqual(
    customRows(rows, [ram, pin]).map((r) => r.id),
    ['2'],
  );
  const next = setField(rows, pin, '6000', 'x');
  assert.deepEqual(next[2], { id: '3', key: 'pin', label: 'Pin', value: '6000' });
  assert.equal(setField(rows, { ...ram, key: 'gpu', label: 'GPU' }, 'M5', '9').length, 4);
});

it('gửi lên: bỏ ô mẫu trống, giữ dòng tự thêm có tên để máy chủ kiểm', () => {
  const rows: SpecRow[] = [
    { id: '1', key: 'ram', label: 'RAM', value: '  ' },
    { id: '2', label: ' Màu viền ', value: ' Titan ' },
    { id: '3', label: '', value: '' },
    { id: '4', label: 'Thiếu giá trị', value: '' },
  ];
  assert.deepEqual(specsToSend(rows, [ram]), {
    specs: [
      { label: 'Màu viền', value: 'Titan' },
      { label: 'Thiếu giá trị', value: '' },
    ],
    ids: ['2', '4'],
  });
});

it('gợi ý thương hiệu theo tên', () => {
  const brand = (name: string, keywords: string[]) => ({
    id: name,
    name,
    slug: name,
    logoUrl: null,
    status: 'ACTIVE' as const,
    keywords,
  });
  const brands = [brand('Bang', ['bang olufsen']), brand('Apple', ['apple', 'iphone'])];
  assert.equal(suggestBrand('Điện thoại iPhone 17', brands)?.name, 'Apple');
  assert.equal(suggestBrand('Loa Bang & Olufsen A1', brands)?.name, 'Bang');
  assert.equal(suggestBrand('Băng keo', brands), null);
});
