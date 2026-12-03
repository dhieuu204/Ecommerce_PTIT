import type { SettingsService } from '@san/nest-common';
import type { GhnClient } from '../locations/ghn.client';
import { FEE_CACHE_MS, ShippingFeeService } from './shipping-fee.service';

const route = {
  fromDistrictId: 1,
  fromWardCode: 'A',
  toDistrictId: 2,
  toWardCode: 'B',
  weight: 500,
};
const settings = { get: jest.fn().mockResolvedValue(30_000) } as unknown as SettingsService;

function make(fee: jest.Mock) {
  const ghn = { configured: true, fee } as unknown as GhnClient;
  return new ShippingFeeService(ghn, settings);
}

describe('ShippingFeeService: nhớ phí GHN theo tuyến', () => {
  it('cùng tuyến trong 5 phút chỉ gọi GHN một lần, quá hạn thì hỏi lại', async () => {
    const fee = jest.fn().mockResolvedValue(22_000);
    const s = make(fee);
    const t0 = 1_000_000;
    expect(await s.quote(route, t0)).toEqual({ fee: 22_000, source: 'GHN' });
    expect(await s.quote(route, t0 + 60_000)).toEqual({ fee: 22_000, source: 'GHN' });
    expect(fee).toHaveBeenCalledTimes(1);
    await s.quote(route, t0 + FEE_CACHE_MS + 1);
    expect(fee).toHaveBeenCalledTimes(2);
  });

  it('khác cân nặng hoặc nơi nhận là tuyến khác', async () => {
    const fee = jest.fn().mockResolvedValue(22_000);
    const s = make(fee);
    await s.quote(route, 0);
    await s.quote({ ...route, weight: 900 }, 0);
    await s.quote({ ...route, toWardCode: 'C' }, 0);
    expect(fee).toHaveBeenCalledTimes(3);
  });

  it('nhiều yêu cầu cùng lúc chỉ gọi GHN một lần', async () => {
    let done!: (v: number) => void;
    const fee = jest.fn().mockReturnValue(new Promise<number>((r) => (done = r)));
    const s = make(fee);
    const all = Promise.all(Array.from({ length: 50 }, () => s.quote(route, 0)));
    done(25_000);
    expect((await all).every((q) => q.fee === 25_000)).toBe(true);
    expect(fee).toHaveBeenCalledTimes(1);
  });

  it('GHN lỗi thì dùng phí dự phòng và không nhớ phí đó', async () => {
    const fee = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(21_000);
    const s = make(fee);
    expect(await s.quote(route, 0)).toEqual({ fee: 30_000, source: 'FALLBACK' });
    expect(await s.quote(route, 1)).toEqual({ fee: 21_000, source: 'GHN' });
  });
});
