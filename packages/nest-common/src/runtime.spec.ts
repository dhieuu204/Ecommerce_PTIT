import { assertRealInProduction, retryOnDeadlock, swaggerEnabled } from './runtime';

describe('assertRealInProduction', () => {
  it('production thiếu khóa thì dừng', () => {
    expect(() => assertRealInProduction('khóa VNPay', false, { NODE_ENV: 'production' })).toThrow(
      'khóa VNPay',
    );
  });

  it('đủ khóa, máy dev, hoặc cố ý cho mô phỏng thì chạy tiếp', () => {
    expect(() => assertRealInProduction('x', true, { NODE_ENV: 'production' })).not.toThrow();
    expect(() => assertRealInProduction('x', false, {})).not.toThrow();
    expect(() =>
      assertRealInProduction('x', false, { NODE_ENV: 'production', ALLOW_SIMULATION: 'true' }),
    ).not.toThrow();
  });
});

describe('swaggerEnabled', () => {
  it('mở khi dev, tắt ở production, đổi được bằng SWAGGER_ENABLED', () => {
    expect(swaggerEnabled({})).toBe(true);
    expect(swaggerEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(swaggerEnabled({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' })).toBe(true);
    expect(swaggerEnabled({ SWAGGER_ENABLED: 'false' })).toBe(false);
  });
});

describe('retryOnDeadlock', () => {
  const noWait = () => Promise.resolve();
  const deadlock = () => Object.assign(new Error('deadlock detected'), { code: '40P01' });

  it('deadlock thì chạy lại tới khi được', async () => {
    let n = 0;
    const result = await retryOnDeadlock(
      async () => {
        if (++n < 3) throw deadlock();
        return 'xong';
      },
      4,
      noWait,
    );
    expect(result).toBe('xong');
    expect(n).toBe(3);
  });

  it('hết lượt thì ném lỗi; lỗi khác không chạy lại', async () => {
    let n = 0;
    const always = async () => {
      n++;
      throw deadlock();
    };
    await expect(retryOnDeadlock(always, 3, noWait)).rejects.toThrow('deadlock');
    expect(n).toBe(3);
    n = 0;
    const other = async () => {
      n++;
      throw new Error('lỗi khác');
    };
    await expect(retryOnDeadlock(other, 3, noWait)).rejects.toThrow('lỗi khác');
    expect(n).toBe(1);
  });
});
