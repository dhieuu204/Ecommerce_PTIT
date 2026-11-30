import { createTestApp, describeDb, resetDb, type TestApp } from './helpers';

describeDb('Cấu hình công khai', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const get = async () => (await t.http().get('/api/payment/v1/public-config').expect(200)).body;

  it('trả phí sàn, mức rút tối thiểu; không trả con số nội bộ hay khóa', async () => {
    const body = await get();
    expect(body.settings).toEqual({ platform_fee_percent_x100: 500, withdraw_min_amount: 50_000 });
    expect(body.limits).toEqual({ receiptMaxMb: 5, codFileMaxMb: 5 });
    expect(Object.keys(body.payment).sort()).toEqual(['sandbox', 'simulated']);
  });
});
