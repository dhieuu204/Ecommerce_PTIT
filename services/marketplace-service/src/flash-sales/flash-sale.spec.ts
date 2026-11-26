import { priceLine, type FlashOffer } from './flash-pricing';
import { parseHours, slotAt, slotStarting, slotsBetween, upcomingSlots } from './slots';

const HOURS = [0, 9, 12, 15, 18, 21];
/** Giờ Việt Nam → Date (UTC+7) */
const vn = (iso: string) => new Date(`${iso}+07:00`);

describe('Khung giờ Flash Sale', () => {
  it('đọc cấu hình giờ: bỏ trùng, sắp xếp; giờ sai thì báo lỗi', () => {
    expect(parseHours('12, 0,9,12')).toEqual([0, 9, 12]);
    expect(() => parseHours('8,25')).toThrow('FLASH_SALE_HOURS');
    expect(() => parseHours('')).toThrow('FLASH_SALE_HOURS');
  });

  it('khung đang chạy kéo tới giờ bắt đầu khung sau', () => {
    expect(slotAt(vn('2026-11-26T13:30:00'), HOURS)).toEqual({
      startAt: vn('2026-11-26T12:00:00'),
      endAt: vn('2026-11-26T15:00:00'),
    });
    // Khung 21h kéo sang 0h hôm sau
    expect(slotAt(vn('2026-11-26T23:59:00'), HOURS)).toEqual({
      startAt: vn('2026-11-26T21:00:00'),
      endAt: vn('2026-11-27T00:00:00'),
    });
    // Đúng giờ bắt đầu thì thuộc khung mới
    expect(slotAt(vn('2026-11-27T09:00:00'), HOURS).startAt).toEqual(vn('2026-11-27T09:00:00'));
  });

  it('giờ đầu ngày không phải 0h: khung cuối kéo qua đêm tới giờ đầu hôm sau', () => {
    expect(slotAt(vn('2026-11-27T03:00:00'), [8, 20])).toEqual({
      startAt: vn('2026-11-26T20:00:00'),
      endAt: vn('2026-11-27T08:00:00'),
    });
  });

  it('chỉ nhận đúng giờ bắt đầu của một khung', () => {
    expect(slotStarting(vn('2026-11-27T18:00:00'), HOURS)).toEqual({
      startAt: vn('2026-11-27T18:00:00'),
      endAt: vn('2026-11-27T21:00:00'),
    });
    expect(slotStarting(vn('2026-11-27T10:00:00'), HOURS)).toBeNull();
    expect(slotStarting(vn('2026-11-27T18:00:01'), HOURS)).toBeNull();
  });

  it('khung đang chạy và các khung sắp tới, theo thứ tự, nối liền nhau', () => {
    const list = upcomingSlots(vn('2026-11-26T13:00:00'), HOURS, 1);
    expect(list[0]!.startAt).toEqual(vn('2026-11-26T12:00:00'));
    expect(list.at(-1)!.startAt).toEqual(vn('2026-11-27T12:00:00'));
    expect(list).toHaveLength(7);
    for (let i = 1; i < list.length; i++) expect(list[i]!.startAt).toEqual(list[i - 1]!.endAt);
    expect(slotsBetween(vn('2026-11-26T15:00:00'), vn('2026-11-26T18:00:00'), HOURS)).toHaveLength(
      1,
    );
  });
});

describe('Giá Flash của một dòng (cả dòng hoặc giá thường)', () => {
  const variant = { price: 1_000_000, originalPrice: 1_200_000 };
  const offer: FlashOffer = {
    itemId: 'f1',
    variantId: 'v1',
    flashPrice: 800_000,
    remaining: 5,
    endAt: vn('2026-11-26T15:00:00'),
  };

  it('không có Flash Sale: giá thường', () => {
    expect(priceLine(variant, 1, undefined, 0, 2)).toEqual({ ...variant, flash: null });
  });

  it('trong suất và giới hạn: giá Flash, gạch ngang giá gốc', () => {
    expect(priceLine(variant, 2, offer, 0, 2)).toEqual({
      price: 800_000,
      originalPrice: 1_200_000,
      flash: { itemId: 'f1', endAt: offer.endAt, flashPrice: 800_000, note: null },
    });
    // Không có giá gốc thì gạch ngang giá bán thường
    expect(priceLine({ price: 1_000_000, originalPrice: null }, 1, offer, 0, 2).originalPrice).toBe(
      1_000_000,
    );
  });

  it('vượt giới hạn mỗi người (tính cả đơn trước): cả dòng giá thường, ghi lý do', () => {
    const r = priceLine(variant, 2, offer, 1, 2);
    expect(r.price).toBe(1_000_000);
    expect(r.flash).toMatchObject({ itemId: null, note: expect.stringContaining('tối đa 1') });
    expect(priceLine(variant, 1, offer, 2, 2).flash!.note).toContain('đã mua đủ 2');
  });

  it('vượt số suất còn lại hoặc hết suất: giá thường', () => {
    const few = { ...offer, remaining: 1 };
    expect(priceLine(variant, 2, few, 0, 5)).toMatchObject({
      price: 1_000_000,
      flash: { itemId: null, note: expect.stringContaining('tối đa 1') },
    });
    expect(priceLine(variant, 1, { ...offer, remaining: 0 }, 0, 5).flash!.note).toContain(
      'hết suất',
    );
  });

  it('shop đã hạ giá bán xuống dưới giá Flash: dùng giá bán', () => {
    expect(priceLine({ price: 700_000, originalPrice: null }, 1, offer, 0, 2)).toEqual({
      price: 700_000,
      originalPrice: null,
      flash: null,
    });
  });
});
