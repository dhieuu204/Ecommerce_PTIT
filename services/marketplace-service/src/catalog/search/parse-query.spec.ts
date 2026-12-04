import { DEFAULT_BRANDS } from '../../brands/default-brands';
import {
  adjacentSwaps,
  applyFixes,
  brandOf,
  correctableWords,
  correctedText,
  foldText,
  hasSearchIntent,
  parseQuery,
  splitGlued,
  toAnyTsQuery,
  toTsQuery,
} from './parse-query';

const ts = (q: string) => toTsQuery(parseQuery(q).groups);

describe('splitGlued: tách từ viết liền', () => {
  it.each([
    ['iphone17', ['iphone', '17']],
    ['iphone17promax', ['iphone', '17', 'pro', 'max']],
    ['ip17', ['iphone', '17']],
    ['s25ultra', ['s25', 'ultra']],
    ['17promax', ['17', 'pro', 'max']],
    ['zflip7', ['z', 'flip7']],
    ['airpods4', ['airpods', '4']],
    ['pro3', ['pro', '3']],
  ])('%s', (token, out) => expect(splitGlued(token)).toEqual(out));

  it('giữ nguyên mã máy và dung lượng', () => {
    for (const t of ['s25', 'a26', 'm5', 'x1404va', '256gb', 'flip7']) {
      expect(splitGlued(t)).toEqual([t]);
    }
  });
});

describe('parseQuery: từ khóa', () => {
  it('bỏ dấu, viết liền, từ thừa', () => {
    expect(foldText('Điện Thoại')).toBe('dien thoai');
    expect(ts('mua iphone 17 gia re')).toBe('iphone:* & 17:*');
    expect(ts('iphone17')).toBe('iphone:* & 17:*');
  });

  it('từ đồng nghĩa và viết tắt', () => {
    expect(ts('ss s25')).toBe('samsung:* & s25:*');
    expect(ts('ip 17 pm')).toBe('iphone:* & 17:* & pro:* & max:*');
    expect(ts('dong ho')).toBe('((dong:* & ho:*) | watch:*)');
    expect(ts('may tinh xach tay')).toBe('(laptop:* | macbook:*)');
    expect(ts('cu sac')).toBe('sac:*');
  });

  it('"ip" đứng một mình vẫn khớp đầu từ', () => {
    expect(ts('ip')).toBe('ip:*');
  });

  it('cụm dài không bị cắt thành từ thừa hoặc màu', () => {
    expect(ts('ban phim')).toBe('ban:* & phim:*');
    const pad = parseQuery('tay cam ps5');
    expect(pad.color).toBeNull();
    expect(toTsQuery(pad.groups)).toBe('tay:* & cam:* & playstation:* & 5:*');
  });

  it('Flip 7 và Flip7 đều khớp', () => {
    expect(ts('jbl flip 7')).toBe('jbl:* & ((flip:* & 7:*) | flip7:*)');
    expect(ts('flip7')).toBe('(flip7:* | (flip:* & 7:*))');
  });

  it('câu chỉ toàn từ thừa vẫn tìm; câu không có chữ thì không', () => {
    expect(ts('mua')).toBe('mua:*');
    expect(hasSearchIntent(parseQuery('&&&'))).toBe(false);
    expect(hasSearchIntent(parseQuery(undefined))).toBe(false);
  });
});

describe('parseQuery: nhận ý định', () => {
  it('dung lượng, kể cả số không kèm GB', () => {
    expect(parseQuery('iphone 17 256gb').storage).toEqual(['256gb']);
    expect(parseQuery('ip17 pm 256').storage).toEqual(['256gb']);
    expect(parseQuery('ipad 1tb').storage).toEqual(['1tb']);
  });

  it('màu chỉ tính khi đứng sau tên hàng', () => {
    expect(parseQuery('iphone 17 cam').color?.key).toBe('cam');
    expect(parseQuery('iphone black').color?.key).toBe('den');
    expect(parseQuery('do choi game').color).toBeNull();
  });

  it.each([
    ['samsung duoi 10tr', undefined, 10_000_000],
    ['samsung dưới 10 triệu', undefined, 10_000_000],
    ['tai nghe duoi 500k', undefined, 500_000],
    ['laptop duoi 30', undefined, 30_000_000],
    ['iphone tren 20tr', 20_000_000, undefined],
    ['iphone tu 5 den 10tr', 5_000_000, 10_000_000],
    ['iphone 5-10tr', 5_000_000, 10_000_000],
    ['iphone 17 35tr', undefined, 35_000_000],
    ['loa duoi 1,5tr', undefined, 1_500_000],
  ])('giá: %s', (q, min, max) => {
    const p = parseQuery(q);
    expect(p.minPrice).toBe(min);
    expect(p.maxPrice).toBe(max);
  });

  it('không nhầm số trong tên thành giá', () => {
    expect(parseQuery('iphone 17 pro max 256').maxPrice).toBeUndefined();
    expect(parseQuery('man hinh 4k').maxPrice).toBeUndefined();
  });

  it('tình trạng hàng', () => {
    expect(parseQuery('iphone cu').condition).toBe('used');
    expect(parseQuery('iphone cũ').condition).toBe('used');
    expect(parseQuery('iphone like new').condition).toBe('used');
    expect(parseQuery('iphone moi').condition).toBe('new');
    expect(parseQuery('cu sac').condition).toBeNull();
  });

  it('hãng và phụ kiện', () => {
    const brand = (q: string) =>
      brandOf(
        parseQuery(q).groups.flatMap((g) => g.alternatives[0] ?? []),
        DEFAULT_BRANDS,
      )?.key;
    expect(brand('ss s25')).toBe('samsung');
    expect(brand('ipad')).toBe('apple');
    // Hãng đứng trước trong danh sách được ưu tiên
    expect(brand('op nomad cho iphone 17')).toBe('nomad');
    expect(brand('tu lanh')).toBeUndefined();
    expect(parseQuery('iphone 17').wantsAccessory).toBe(false);
    expect(parseQuery('op iphone 17').wantsAccessory).toBe(true);
    expect(parseQuery('sac samsung').wantsAccessory).toBe(true);
  });

  it('ví dụ đầy đủ', () => {
    const p = parseQuery('ip17 pm 256 cam duoi 35tr');
    expect(toTsQuery(p.groups)).toBe('iphone:* & 17:* & pro:* & max:*');
    expect(p).toMatchObject({ storage: ['256gb'], maxPrice: 35_000_000 });
    expect(p.color?.key).toBe('cam');
  });

  it('truy vấn chỉ gồm chữ thường và số, an toàn cho to_tsquery', () => {
    expect(ts("ip' & | !:*()")).toBe('ip:*');
  });
});

describe('sửa chính tả và nới điều kiện', () => {
  it('chỉ thử sửa từ đơn từ 4 chữ cái', () => {
    const { groups } = parseQuery('ipone 17 abc');
    expect(correctableWords(groups)).toEqual(['ipone']);
  });

  it('thay từ đã sửa và hiện lại câu cho khách', () => {
    const { groups } = parseQuery('ipone 17');
    const fixes = new Map([['ipone', 'iphone']]);
    expect(toTsQuery(applyFixes(groups, fixes))).toBe('iphone:* & 17:*');
    expect(correctedText(' ipone 17 ', fixes)).toBe('iphone 17');
  });

  it('nới điều kiện: khớp một nhóm có chữ, bỏ số đứng riêng', () => {
    expect(toAnyTsQuery(parseQuery('iphone 99').groups)).toBe('iphone:*');
    expect(toAnyTsQuery(parseQuery('99').groups)).toBeNull();
  });
});

describe('gõ đảo thứ tự 2 ký tự (Test 3, DM-14)', () => {
  it('sinh mọi cách đảo 2 ký tự liền nhau, có cả từ đúng', () => {
    expect(adjacentSwaps('iphnoe')).toContain('iphone');
    expect(adjacentSwaps('samsugn')).toContain('samsung');
    expect(adjacentSwaps('abcd')).toEqual(['bacd', 'acbd', 'abdc']);
  });
  it('bỏ cặp ký tự giống nhau (đảo không đổi gì)', () => {
    expect(adjacentSwaps('aabb')).toEqual(['abab']);
  });
});
