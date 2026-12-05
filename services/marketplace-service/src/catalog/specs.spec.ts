import {
  buildCategoryFilters,
  displaySpecs,
  normalizeSpecs,
  parseDescriptionSpecs,
  parseBrandList,
  parseSpecSelection,
  priceRangesOf,
  specsFromDescription,
  templateOf,
  type FilterRow,
  type SpecField,
} from './specs';

const TEMPLATE: SpecField[] = [
  { key: 'ram', label: 'RAM', filterable: true },
  { key: 'os', label: 'Hệ điều hành', options: ['Android', 'iOS'], filterable: true },
  { key: 'pin', label: 'Dung lượng pin', filterable: false },
];

describe('mẫu thông số theo danh mục', () => {
  it('danh mục con chưa đặt thì theo cha, đã đặt thì dùng của mình', () => {
    const parent = { specTemplate: TEMPLATE, priceRanges: [{ max: 5 }] };
    expect(templateOf({ specTemplate: [], priceRanges: [], parent })).toBe(TEMPLATE);
    const own = [{ key: 'x', label: 'X', filterable: false }];
    expect(templateOf({ specTemplate: own, priceRanges: [], parent })).toBe(own);
    expect(templateOf({ specTemplate: [], priceRanges: [], parent: null })).toEqual([]);
    expect(priceRangesOf({ specTemplate: [], priceRanges: [], parent })).toEqual([{ max: 5 }]);
  });
});

describe('chép thông số từ mô tả hàng cũ', () => {
  const description = [
    'Điện thoại chính hãng.',
    '',
    'Thông số nổi bật',
    '- RAM: 8 GB',
    '- Chip: Apple A20: bản Pro',
    '- ram: 12 GB',
    '- Dòng không có dấu hai chấm',
    '',
    'Bảo hành: 12 tháng chính hãng.',
    '- Ghi chú: không phải thông số',
  ].join('\n');

  it('chỉ lấy khúc thông số, giữ dấu hai chấm trong giá trị, dừng ở dòng trống', () => {
    expect(parseDescriptionSpecs(description)).toEqual([
      { label: 'RAM', value: '8 GB' },
      { label: 'Chip', value: 'Apple A20: bản Pro' },
      { label: 'ram', value: '12 GB' },
    ]);
    expect(parseDescriptionSpecs('Không có gì: cả')).toEqual([]);
    expect(
      parseDescriptionSpecs('Thông số nổi bật\r\n- RAM: 8 GB\r\n- Pin: 5000 mAh'),
    ).toHaveLength(2);
  });

  it('nhãn trùng mẫu thì gắn mã ô, còn lại là dòng riêng; bỏ dòng trùng', () => {
    expect(specsFromDescription(description, TEMPLATE)).toEqual([
      { key: 'ram', label: 'RAM', value: '8 GB' },
      { label: 'Chip', value: 'Apple A20: bản Pro' },
    ]);
    expect(specsFromDescription('Thông số nổi bật\n- he dieu hanh: iOS', TEMPLATE)).toEqual([
      { key: 'os', label: 'Hệ điều hành', value: 'iOS' },
    ]);
  });
});

describe('thông số seller nhập', () => {
  it('lấy nhãn theo mẫu, xếp theo mẫu, dòng riêng ở cuối, bỏ dòng trống', () => {
    const r = normalizeSpecs(
      [
        { label: 'Màu   viền', value: 'Bạc' },
        { key: 'pin', label: 'sai nhãn', value: ' 5000   mAh ' },
        { key: 'ram', label: '', value: '8 GB' },
        { key: 'os', label: '', value: '   ' },
        { label: ' ', value: '' },
      ],
      TEMPLATE,
    );
    expect(r.errors).toEqual({});
    expect(r.specs).toEqual([
      { key: 'ram', label: 'RAM', value: '8 GB' },
      { key: 'pin', label: 'Dung lượng pin', value: '5000 mAh' },
      { label: 'Màu viền', value: 'Bạc' },
    ]);
  });

  it('tự gõ trùng nhãn của mẫu thì tính là ô của mẫu', () => {
    expect(normalizeSpecs([{ label: 'ram', value: '8 GB' }], TEMPLATE).specs).toEqual([
      { key: 'ram', label: 'RAM', value: '8 GB' },
    ]);
  });

  it('mã không còn trong mẫu thành dòng riêng', () => {
    expect(normalizeSpecs([{ key: 'cu', label: 'Cũ', value: 'a' }], TEMPLATE).specs).toEqual([
      { label: 'Cũ', value: 'a' },
    ]);
  });

  it('báo lỗi đúng ô: trùng, thiếu tên, thiếu giá trị, ngoài danh sách chọn', () => {
    const r = normalizeSpecs(
      [
        { key: 'ram', label: '', value: '8 GB' },
        { label: 'RAM', value: '12 GB' },
        { label: ' ', value: 'x' },
        { key: 'os', label: '', value: 'Windows' },
        { label: 'Chất liệu', value: ' ' },
      ],
      TEMPLATE,
    );
    expect(Object.keys(r.errors).sort()).toEqual([
      'specs.1.label',
      'specs.2.label',
      'specs.3.value',
      'specs.4.value',
    ]);
    const typed = normalizeSpecs([{ label: 'he dieu hanh', value: 'Windows' }], TEMPLATE);
    expect(Object.keys(typed.errors)).toEqual(['specs.0.value']);
  });

  it('admin đổi nhãn thì hàng cũ hiện nhãn mới; ô đã bỏ khỏi mẫu hiện nhãn cũ', () => {
    const renamed = [{ ...TEMPLATE[0]!, label: 'Bộ nhớ RAM' }];
    expect(
      displaySpecs(
        [
          { key: 'ram', label: 'RAM', value: '8 GB' },
          { key: 'pin', label: 'Dung lượng pin', value: '5000 mAh' },
        ],
        renamed,
      ),
    ).toEqual([
      { key: 'ram', label: 'Bộ nhớ RAM', value: '8 GB' },
      { label: 'Dung lượng pin', value: '5000 mAh' },
    ]);
  });
});

describe('bộ lọc danh mục', () => {
  const row = (brand: string | null, ram?: string, os?: string): FilterRow => ({
    brand: brand ? { slug: brand, name: brand.toUpperCase() } : null,
    specs: [
      ...(ram ? [{ key: 'ram', label: 'RAM', value: ram }] : []),
      ...(os ? [{ key: 'os', label: 'Hệ điều hành', value: os }] : []),
    ],
  });
  const rows = [
    row('a', '16 GB', 'Android'),
    row('a', '8 GB', 'Android'),
    row('b', '8 GB', 'iOS'),
    row(null, '8 GB'),
  ];

  it('đếm hãng và thông số lọc được, số nhỏ đứng trước', () => {
    const f = buildCategoryFilters(rows, TEMPLATE, { brands: [], specs: {} });
    expect(f.brands).toEqual([
      { value: 'a', label: 'A', count: 2 },
      { value: 'b', label: 'B', count: 1 },
    ]);
    expect(f.specs.map((s) => s.key)).toEqual(['ram', 'os']);
    expect(f.specs[0]!.values).toEqual([
      { value: '8 GB', label: '8 GB', count: 3 },
      { value: '16 GB', label: '16 GB', count: 1 },
    ]);
  });

  it('mỗi bộ lọc đếm trên các bộ lọc còn lại', () => {
    const f = buildCategoryFilters(rows, TEMPLATE, { brands: ['a'], specs: { ram: ['8 GB'] } });
    // Hãng: chỉ áp RAM 8 GB
    expect(f.brands.map((b) => [b.value, b.count])).toEqual([
      ['a', 1],
      ['b', 1],
    ]);
    // RAM: chỉ áp hãng a, vẫn thấy 16 GB để đổi
    expect(f.specs.find((s) => s.key === 'ram')!.values.map((v) => v.count)).toEqual([1, 1]);
  });

  it('giá trị đang chọn vẫn hiện khi không còn hàng, để bỏ chọn được', () => {
    const f = buildCategoryFilters(rows, TEMPLATE, { brands: [], specs: { ram: ['64 GB'] } });
    expect(f.specs.find((s) => s.key === 'ram')!.values).toContainEqual({
      value: '64 GB',
      label: '64 GB',
      count: 0,
    });
  });

  it('thông số chỉ có một giá trị mà mọi hàng đều có thì không hiện bộ lọc (lọc vô ích)', () => {
    const f = buildCategoryFilters([row('a', '8 GB'), row('b', '8 GB')], TEMPLATE, {
      brands: [],
      specs: {},
    });
    expect(f.specs).toEqual([]);
  });

  it('thông số một giá trị nhưng chỉ vài hàng có (ô mới thêm) vẫn hiện vì lọc ra được (Test 3, DM-04)', () => {
    // Chỉ 1 trong 3 hàng chọn "Android": chọn giá trị này thu hẹp từ 3 còn 1
    const f = buildCategoryFilters(
      [row('a', '8 GB', 'Android'), row('a', '16 GB'), row('b', '8 GB')],
      TEMPLATE,
      {
        brands: [],
        specs: {},
      },
    );
    expect(f.specs.find((s) => s.key === 'os')!.values).toEqual([
      { value: 'Android', label: 'Android', count: 1 },
    ]);
  });

  it('chọn nhiều hãng: thông số đếm trên hàng của mọi hãng đã chọn (Test 3, DM-01)', () => {
    const f = buildCategoryFilters(rows, TEMPLATE, { brands: ['a', 'b'], specs: {} });
    // 3 hàng của a và b: 8 GB x2, 16 GB x1; hàng không gắn hãng bị loại
    expect(f.specs.find((s) => s.key === 'ram')!.values.map((v) => [v.value, v.count])).toEqual([
      ['8 GB', 2],
      ['16 GB', 1],
    ]);
    // Danh sách hãng vẫn đủ để chọn thêm hay bỏ bớt
    expect(f.brands.map((b) => b.value)).toEqual(['a', 'b']);
  });
});

describe('tham số brand', () => {
  it('một hoặc nhiều mã cách nhau bởi dấu phẩy; bỏ mã sai dạng, mã trùng; tối đa 10', () => {
    expect(parseBrandList('samsung')).toEqual(['samsung']);
    expect(parseBrandList(' samsung , Xiaomi,samsung ')).toEqual(['samsung', 'xiaomi']);
    expect(parseBrandList("apple,<script>,a b,'")).toEqual(['apple']);
    expect(parseBrandList('')).toEqual([]);
    expect(parseBrandList(undefined)).toEqual([]);
    const many = Array.from({ length: 15 }, (_, i) => `h${i}`).join(',');
    expect(parseBrandList(many)).toHaveLength(10);
  });
});

describe('tham số specs', () => {
  it('đúng dạng thì đọc, sai dạng trả null', () => {
    expect(parseSpecSelection('{"ram":["8 GB","16 GB"]}')).toEqual({ ram: ['8 GB', '16 GB'] });
    for (const bad of [
      'x',
      '[]',
      'null',
      '{"ram":"8 GB"}',
      '{"ram":[]}',
      '{"ram":[1]}',
      '{"RAM":["8"]}',
      `{"ram":["${'x'.repeat(201)}"]}`,
      JSON.stringify({ ram: Array(11).fill('x') }),
      JSON.stringify(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, ['a']]))),
    ]) {
      expect(parseSpecSelection(bad)).toBeNull();
    }
  });
});
