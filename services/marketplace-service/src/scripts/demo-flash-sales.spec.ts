import { flashSaleSeedEnd } from './demo-flash-sales';

describe('flashSaleSeedEnd', () => {
  // 17/12/2026 14:00 giờ Việt Nam
  const now = new Date('2026-12-17T07:00:00Z');

  it('không đặt ngày: hết ngày mai theo giờ Việt Nam', () => {
    expect(flashSaleSeedEnd(now).toISOString()).toBe('2026-12-18T17:00:00.000Z');
    expect(flashSaleSeedEnd(now, ' ').toISOString()).toBe('2026-12-18T17:00:00.000Z');
  });

  it('đặt ngày: hết ngày đó theo giờ Việt Nam', () => {
    expect(flashSaleSeedEnd(now, '2026-12-27').toISOString()).toBe('2026-12-27T17:00:00.000Z');
  });

  it('ngày sai dạng hoặc đã qua thì báo lỗi, không nạp nhầm', () => {
    expect(() => flashSaleSeedEnd(now, '27/12/2026')).toThrow('YYYY-MM-DD');
    expect(() => flashSaleSeedEnd(now, '2026-12-16')).toThrow('đã qua');
  });
});
