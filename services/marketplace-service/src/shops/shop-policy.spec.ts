import { freeShipView, isOnVacation, shopShippingDiscount, vacationView } from './shop-policy';

describe('shop tạm nghỉ (SHP-09)', () => {
  const now = new Date('2026-12-01T05:00:00Z');
  const s = { onVacation: true, vacationNote: 'Về quê', vacationUntil: null as Date | null };

  it('không đặt ngày mở lại: nghỉ tới khi tắt; quá ngày mở lại thì tự bán lại', () => {
    expect(isOnVacation(s, now)).toBe(true);
    expect(isOnVacation({ ...s, onVacation: false }, now)).toBe(false);
    const until = new Date('2026-12-01T05:00:01Z');
    expect(isOnVacation({ ...s, vacationUntil: until }, now)).toBe(true);
    expect(isOnVacation({ ...s, vacationUntil: until }, until)).toBe(false);
  });

  it('chỉ lộ lời nhắn khi đang nghỉ', () => {
    expect(vacationView(s, now)).toEqual({ note: 'Về quê', until: null });
    expect(vacationView({ ...s, onVacation: false }, now)).toBeNull();
  });
});

describe('miễn phí ship do shop chịu (SHP-10)', () => {
  const rule = { freeShipMinOrder: 300_000, freeShipMax: 20_000 };

  it('chưa bật hoặc chưa đạt đơn tối thiểu thì 0', () => {
    expect(
      shopShippingDiscount({ freeShipMinOrder: null, freeShipMax: null }, 900_000, 30_000),
    ).toBe(0);
    expect(shopShippingDiscount(rule, 299_999, 30_000)).toBe(0);
  });

  it('tới mức tối đa shop đặt, không quá phí ship, không quá tiền hàng', () => {
    expect(shopShippingDiscount(rule, 300_000, 30_000)).toBe(20_000);
    expect(shopShippingDiscount(rule, 300_000, 15_000)).toBe(15_000);
    const free = { freeShipMinOrder: 0, freeShipMax: null };
    expect(shopShippingDiscount(free, 300_000, 30_000)).toBe(30_000);
    expect(shopShippingDiscount(free, 10_000, 30_000)).toBe(10_000);
    expect(shopShippingDiscount(free, 0, 30_000)).toBe(0);
    expect(shopShippingDiscount(free, 300_000, 0)).toBe(0);
  });

  it('hiện điều kiện cho người mua khi bật', () => {
    expect(freeShipView(rule)).toEqual({ minOrder: 300_000, max: 20_000 });
    expect(freeShipView({ freeShipMinOrder: null, freeShipMax: 5 })).toBeNull();
  });
});
