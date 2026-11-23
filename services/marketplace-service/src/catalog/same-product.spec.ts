import { compareListings, isUsedListing, sameProductKey } from './same-product';

describe('sameProductKey: cùng một sản phẩm ở nhiều shop', () => {
  it('bỏ phần shop tự thêm vào tên', () => {
    const key = 'iphone 17 pro max';
    for (const name of [
      'Điện thoại iPhone 17 Pro Max',
      '[Chính hãng VN/A] Điện thoại iPhone 17 Pro Max',
      'Điện thoại iPhone 17 Pro Max - Hàng chính hãng',
      'Điện thoại iPhone 17 Pro Max | Bảo hành 12 tháng',
      'Điện thoại iPhone 17 Pro Max - Nguyên seal, bảo hành chính hãng',
      'Điện thoại iPhone 17 Pro Max cũ đẹp 99%',
      'iPhone 17 Pro Max chính hãng',
    ]) {
      expect(sameProductKey(name)).toBe(key);
    }
  });

  it('khác đời máy thì khác khóa', () => {
    const key = sameProductKey('Điện thoại iPhone 17 Pro');
    expect(sameProductKey('Điện thoại iPhone 17 Pro Max')).not.toBe(key);
    expect(sameProductKey('Điện thoại iPhone 17')).not.toBe(key);
  });

  it('giữ phần gạch ngang thuộc mã máy', () => {
    expect(sameProductKey('Laptop Asus Vivobook 14 X1404VA - EB260W (Core 5 120U, 16GB)')).toBe(
      'laptop asus vivobook 14 x1404va eb260w core 5 120u 16gb',
    );
  });

  it('tên chỉ có chữ quảng cáo thì khóa rỗng', () => {
    expect(sameProductKey('[Chính hãng] chính hãng')).toBe('');
  });
});

describe('isUsedListing', () => {
  it('nhận hàng cũ, không nhầm chữ có dấu khác', () => {
    expect(isUsedListing('iPhone 16 cũ đẹp 99%')).toBe(true);
    expect(isUsedListing('iPhone 16 (like new)')).toBe(true);
    expect(isUsedListing('iPhone 16')).toBe(false);
    expect(isUsedListing('Sạc dụng cụ đa năng')).toBe(false);
  });
});

describe('compareListings: xếp shop để so giá', () => {
  const row = (id: string, minPrice: number, name = 'iPhone 17', inStock = true) => ({
    id,
    name,
    minPrice,
    inStock,
  });

  it('hàng mới trước hàng cũ, rẻ trước; giá tốt nhất chỉ tính hàng mới', () => {
    const out = compareListings(
      [row('a', 30), row('used', 20, 'iPhone 17 cũ đẹp 99%'), row('b', 28)],
      'a',
    );
    expect(out.map((r) => r.id)).toEqual(['b', 'a', 'used']);
    expect(out.map((r) => r.bestPrice)).toEqual([true, false, false]);
    expect(out.find((r) => r.id === 'a')!.current).toBe(true);
    expect(out.find((r) => r.id === 'used')!.used).toBe(true);
  });

  it('hàng hết không được nhãn giá tốt nhất và xếp sau hàng còn', () => {
    const out = compareListings(
      [row('out', 10, 'iPhone 17', false), row('a', 30), row('b', 28)],
      'a',
    );
    expect(out.map((r) => r.id)).toEqual(['b', 'a', 'out']);
    expect(out.find((r) => r.id === 'out')!.bestPrice).toBe(false);
    expect(out.find((r) => r.id === 'b')!.bestPrice).toBe(true);
  });

  it('chỉ một shop hàng mới thì không có nhãn; bằng giá thì cùng có nhãn', () => {
    expect(
      compareListings([row('a', 30), row('u', 20, 'iPhone 17 cũ')], 'a').some((r) => r.bestPrice),
    ).toBe(false);
    expect(compareListings([row('a', 30), row('b', 30)], 'a').every((r) => r.bestPrice)).toBe(true);
  });
});
