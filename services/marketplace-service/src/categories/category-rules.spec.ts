import { cleanPriceRanges, cleanTemplate } from './category-rules';

/** Các ô báo lỗi của một lời gọi sai */
function errorFields(run: () => unknown): string[] {
  try {
    run();
  } catch (e) {
    return Object.keys((e as { details: { fields: Record<string, string> } }).details.fields);
  }
  return [];
}

describe('mẫu thông số admin đặt (CAT-06)', () => {
  it('ô mới lấy mã theo tên, không trùng mã đang có; ô cũ giữ mã dù đổi tên', () => {
    expect(
      cleanTemplate([
        { label: 'Dung lượng  pin' },
        { key: 'dung_luong_pin', label: 'Pin (cũ)', filterable: true },
        { label: '***' },
      ]),
    ).toEqual([
      { key: 'dung_luong_pin_2', label: 'Dung lượng pin', filterable: false },
      { key: 'dung_luong_pin', label: 'Pin (cũ)', filterable: true },
      { key: 'spec', label: '***', filterable: false },
    ]);
  });

  it('bỏ giá trị chọn trống và trùng', () => {
    expect(cleanTemplate([{ label: 'RAM', options: [' 8 GB ', '8 GB', '', '12  GB'] }])).toEqual([
      { key: 'ram', label: 'RAM', options: ['8 GB', '12 GB'], filterable: false },
    ]);
  });

  it('trùng tên (không phân biệt hoa thường, dấu) hoặc trùng mã thì báo lỗi', () => {
    expect(errorFields(() => cleanTemplate([{ label: 'Màu' }, { label: 'mau' }]))).toEqual([
      'specTemplate.1.label',
    ]);
    expect(
      errorFields(() =>
        cleanTemplate([
          { key: 'a', label: 'A' },
          { key: 'a', label: 'B' },
        ]),
      ),
    ).toEqual(['specTemplate.1.label']);
  });
});

describe('mức giá lọc nhanh (CAT-06)', () => {
  it('xếp từ rẻ đến đắt, bỏ đầu trống', () => {
    expect(cleanPriceRanges([{ min: 20, max: null }, { min: 10, max: 20 }, { max: 10 }])).toEqual([
      { max: 10 },
      { min: 10, max: 20 },
      { min: 20 },
    ]);
  });

  it('thiếu cả hai đầu, hoặc đầu dưới không nhỏ hơn đầu trên thì báo lỗi', () => {
    expect(errorFields(() => cleanPriceRanges([{}, { min: 10, max: 10 }, { min: 1 }]))).toEqual([
      'priceRanges.0',
      'priceRanges.1',
    ]);
  });
});
