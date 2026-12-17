import { parseQuery } from './parse-query';
import {
  applyFacets,
  buildFacets,
  isAccessory,
  matchesVariantIntent,
  scoreRow,
  sortRows,
  textScore,
  type SearchRow,
} from './rank';

let seq = 0;
function row(name: string, over: Partial<SearchRow> = {}): SearchRow {
  seq += 1;
  return {
    id: `p${seq}`,
    shopId: 'shop-1',
    name,
    minPrice: 1000,
    soldCount: 10,
    ratingCount: 2,
    ratingTotal: 10,
    createdAt: new Date(Date.UTC(2026, 0, 1)),
    brand: null,
    category: { slug: 'iphone', parent: { slug: 'dien-thoai' } },
    shop: {
      pickupAddress: '1 Kim Mã, Ba Đình, Hà Nội',
      ratingCount: 2,
      ratingTotal: 10,
      official: false,
    },
    variants: [{ option1Value: 'Đen', option2Value: '256GB', price: 1000, stock: 5, reserved: 0 }],
    ...over,
  };
}

const CASE = { slug: 'op-lung', parent: { slug: 'phu-kien' } };
const ranked = (q: string, rows: SearchRow[]) => {
  const p = parseQuery(q);
  return sortRows(rows, 'relevance', p, p.groups).map((r) => r.name);
};

describe('textScore', () => {
  it('khớp đúng mẫu cao hơn mẫu dài hơn', () => {
    const { groups } = parseQuery('iphone 17');
    expect(textScore('Điện thoại iPhone 17', groups)).toBeGreaterThan(
      textScore('Điện thoại iPhone 17 Pro Max', groups),
    );
  });

  it('phần shop tự thêm vào tên không làm giảm điểm', () => {
    const { groups } = parseQuery('iphone 17');
    expect(textScore('[Chính hãng VN/A] Điện thoại iPhone 17 - Hàng chính hãng', groups)).toBe(
      textScore('Điện thoại iPhone 17', groups),
    );
  });
});

describe('xếp hạng', () => {
  it('máy đứng trên ốp lưng cùng tên', () => {
    const out = ranked('iphone 17 pro max', [
      row('Ốp lưng Magnetic iPhone 18 Pro Max/ 17 Pro Max NOMAD', {
        category: CASE,
        soldCount: 99,
      }),
      row('Điện thoại iPhone 17 Pro Max'),
    ]);
    expect(out[0]).toBe('Điện thoại iPhone 17 Pro Max');
  });

  it('tìm ốp thì ốp lên đầu', () => {
    const p = parseQuery('op iphone 17');
    const accessory = row('Ốp lưng iPhone 17', { category: CASE });
    const phone = row('Điện thoại iPhone 17');
    expect(isAccessory(accessory)).toBe(true);
    expect(scoreRow(accessory, p, p.groups, 10)).toBeGreaterThan(scoreRow(phone, p, p.groups, 10));
  });

  it('"iphone 17" đưa đúng mẫu lên trên bản Pro', () => {
    const out = ranked('iphone 17', [
      row('Điện thoại iPhone 17 Pro Max', { soldCount: 2000 }),
      row('Điện thoại iPhone 17', { soldCount: 100 }),
    ]);
    expect(out[0]).toBe('Điện thoại iPhone 17');
  });

  it('hàng còn đứng trên hàng hết, hàng mới đứng trên hàng cũ', () => {
    const soldOut = row('iPhone 17', {
      variants: [{ option1Value: '', option2Value: '', price: 1, stock: 0, reserved: 0 }],
    });
    expect(ranked('iphone 17', [soldOut, row('iPhone 17 chính hãng')])[0]).toBe(
      'iPhone 17 chính hãng',
    );
    expect(ranked('iphone 17', [row('iPhone 17 cũ đẹp 99%'), row('iPhone 17')])[0]).toBe(
      'iPhone 17',
    );
  });

  it('câu tìm chung chung: mỗi mẫu một tin lên trước, mẫu bán chạy nhiều shop không chiếm hết top 5', () => {
    const HEADPHONE = { slug: 'tai-nghe', parent: { slug: 'am-thanh' } };
    const buds = (shop: string, sold: number) =>
      row(`Tai nghe TWS Samsung Galaxy Buds3 Pro R630N${shop}`, {
        category: HEADPHONE,
        soldCount: sold,
      });
    const fe = (shop: string, sold: number) =>
      row(`Tai nghe Bluetooth Samsung Galaxy Buds3 FE R420N${shop}`, {
        category: HEADPHONE,
        soldCount: sold,
      });
    const airpods = row('AirPods 4 (chống ồn)', { category: HEADPHONE, soldCount: 58 });
    const out = ranked('tai nghe', [
      buds('', 246),
      buds(' - Hàng chính hãng', 115),
      buds(' - Chính hãng', 148),
      fe('', 230),
      fe(' - Chính hãng', 199),
      fe(' - Đổi mới 30 ngày', 218),
      airpods,
    ]);
    expect(out.slice(0, 5)).toContain('AirPods 4 (chống ồn)');
    expect(out.slice(0, 3)).toEqual([
      'Tai nghe TWS Samsung Galaxy Buds3 Pro R630N',
      'Tai nghe Bluetooth Samsung Galaxy Buds3 FE R420N',
      'AirPods 4 (chống ồn)',
    ]);
  });

  it('câu tìm đúng một mẫu: các tin của mẫu đó vẫn đứng đầu dù nhiều gian hàng', () => {
    const out = ranked('iphone 17 pro max', [
      row('Điện thoại iPhone 17 Pro Max', { soldCount: 300 }),
      row('Điện thoại iPhone 17 Pro Max - Chính hãng', { soldCount: 200 }),
      row('Điện thoại iPhone 17 Pro', { soldCount: 900 }),
    ]);
    expect(out.slice(0, 2).every((n) => n.includes('17 Pro Max'))).toBe(true);
  });

  it('khách hỏi hàng cũ thì hàng cũ không bị trừ điểm', () => {
    const p = parseQuery('iphone 17 cu');
    const used = row('iPhone 17 cũ đẹp 99%');
    const plain = parseQuery('iphone 17');
    expect(scoreRow(used, p, p.groups, 10)).toBeGreaterThan(
      scoreRow(used, plain, plain.groups, 10),
    );
  });

  it('các cách sắp xếp khác; bằng nhau thì mới hơn trước', () => {
    const p = parseQuery('iphone');
    const old = row('iPhone A', { minPrice: 5, soldCount: 1 });
    const fresh = row('iPhone B', {
      minPrice: 9,
      soldCount: 7,
      createdAt: new Date(Date.UTC(2026, 5, 1)),
    });
    const ids = (s: Parameters<typeof sortRows>[1]) =>
      sortRows([old, fresh], s, p, p.groups).map((r) => r.id);
    expect(ids('price_asc')).toEqual([old.id, fresh.id]);
    expect(ids('price_desc')).toEqual([fresh.id, old.id]);
    expect(ids('best_selling')).toEqual([fresh.id, old.id]);
    expect(ids('newest')).toEqual([fresh.id, old.id]);
  });
});

describe('shop Chính hãng', () => {
  it('được đủ điểm uy tín shop nên đứng trên shop thường cùng điều kiện', () => {
    const p = parseQuery('iphone 17');
    const plain = row('iPhone 17');
    // Shop thường 4 sao; cùng shop đó có nhãn thì tính như 5 sao
    plain.shop = { ...plain.shop, ratingTotal: 8 };
    const official = row('iPhone 17', { shop: { ...plain.shop, official: true } });
    expect(scoreRow(official, p, p.groups, 10)).toBeGreaterThan(scoreRow(plain, p, p.groups, 10));
  });
});

describe('matchesVariantIntent', () => {
  const r = row('iPhone 17', {
    variants: [
      { option1Value: 'Cam Vũ Trụ', option2Value: '256GB', price: 30, stock: 2, reserved: 0 },
      { option1Value: 'Đen', option2Value: '512GB', price: 40, stock: 2, reserved: 0 },
      { option1Value: 'XANHLÁ', option2Value: '1TB', price: 50, stock: 2, reserved: 2 },
    ],
  });

  it('dung lượng, màu, giá phải đúng trên cùng một phân loại', () => {
    expect(matchesVariantIntent(r, parseQuery('iphone 256gb cam'))).toBe(true);
    expect(matchesVariantIntent(r, parseQuery('iphone 512gb cam'))).toBe(false);
  });

  it('phân loại hết hàng không tính', () => {
    expect(matchesVariantIntent(r, parseQuery('iphone 1tb'))).toBe(false);
  });

  it('dung lượng nằm trong tên vẫn tính', () => {
    const mac = row('MacBook Air 13 inch M5 16GB/512GB', {
      variants: [{ option1Value: 'Bạc', option2Value: '', price: 1, stock: 1, reserved: 0 }],
    });
    expect(matchesVariantIntent(mac, parseQuery('macbook 16gb'))).toBe(true);
  });
});

describe('bộ lọc có số đếm', () => {
  const apple = { slug: 'apple', name: 'Apple' };
  const hn = row('iPhone 17', { brand: apple });
  const hcm = row('Samsung Galaxy S25', {
    brand: { slug: 'samsung', name: 'Samsung' },
    shop: {
      pickupAddress: '1 Lê Lợi, Quận 1, Hồ Chí Minh',
      ratingCount: 0,
      ratingTotal: 0,
      official: true,
    },
  });
  const used = row('iPhone 16 cũ đẹp 99%', {
    brand: apple,
    variants: [{ option1Value: '', option2Value: '', price: 1, stock: 0, reserved: 0 }],
  });
  // Tên có chữ "iPhone" nhưng không gắn hãng thì không tính vào hãng nào
  const rows = [hn, hcm, used];
  const noBrand = row('Ốp lưng iPhone 17');

  it('đếm theo hãng, nơi bán, tình trạng, còn hàng', () => {
    const f = buildFacets(rows, {});
    expect(f.brands).toEqual([
      { value: 'apple', label: 'Apple', count: 2 },
      { value: 'samsung', label: 'Samsung', count: 1 },
    ]);
    expect(f.locations).toEqual([
      { value: 'Hà Nội', label: 'Hà Nội', count: 2 },
      { value: 'TP.HCM', label: 'TP.HCM', count: 1 },
    ]);
    expect(f.conditions).toEqual([
      { value: 'new', label: 'Hàng mới', count: 2 },
      { value: 'used', label: 'Hàng cũ', count: 1 },
    ]);
    expect(f.inStock).toBe(2);
    expect(f.official).toBe(1);
  });

  it('mỗi bộ lọc đếm trên các bộ lọc còn lại', () => {
    const f = buildFacets(rows, { brands: ['samsung'] });
    // Hãng vẫn thấy đủ để đổi lựa chọn, nơi bán chỉ còn của Samsung
    expect(f.brands.map((b) => b.value)).toEqual(['apple', 'samsung']);
    expect(f.locations).toEqual([{ value: 'TP.HCM', label: 'TP.HCM', count: 1 }]);
  });

  it('áp dụng bộ lọc', () => {
    expect(applyFacets(rows, { brands: ['apple'], condition: 'used' })).toEqual([used]);
    expect(applyFacets(rows, { location: 'TP.HCM' })).toEqual([hcm]);
    expect(applyFacets(rows, { inStock: true })).toEqual([hn, hcm]);
    expect(applyFacets(rows, { official: true })).toEqual([hcm]);
    expect(applyFacets([...rows, noBrand], { brands: ['apple'] })).toEqual([hn, used]);
    // Chọn nhiều hãng: hàng của hãng nào trong số đã chọn cũng ra, hàng không gắn hãng thì không (Test 3, DM-01)
    expect(applyFacets([...rows, noBrand], { brands: ['apple', 'samsung'] })).toEqual([
      hn,
      hcm,
      used,
    ]);
    expect(applyFacets([...rows, noBrand], { brands: [] })).toEqual([...rows, noBrand]);
  });
});
