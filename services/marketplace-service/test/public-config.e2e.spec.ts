import { SettingsService } from '@san/nest-common';
import { makeUser } from './helpers';
import { createTestApp, describeDb, resetDb, type TestApp } from './helpers';

describeDb('Cấu hình công khai', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const get = async () => (await t.http().get('/api/market/v1/public-config').expect(200)).body;

  it('không cần đăng nhập; trả con số chính sách, giới hạn nhập liệu, không lộ con số nội bộ', async () => {
    const body = await get();
    expect(body.settings).toMatchObject({ payment_minutes: 15, complete_days: 7, review_days: 30 });
    expect(body.settings).not.toHaveProperty('stock_hold_minutes');
    expect(body.limits).toMatchObject({
      shopLogoMaxMb: 2,
      returnMaxImages: 6,
      productMaxImages: 9,
    });
    expect(JSON.stringify(body)).not.toMatch(/token|secret|key/i);
    expect(typeof body.shipping.sandbox).toBe('boolean');
  });

  it('admin đổi con số thì web nhận số mới', async () => {
    await t.app
      .get(SettingsService)
      .update(makeUser('Quản Trị', ['SYSTEM']), 'complete_days', 10, 'Thử đổi hạn');
    expect((await get()).settings.complete_days).toBe(10);
  });
});
