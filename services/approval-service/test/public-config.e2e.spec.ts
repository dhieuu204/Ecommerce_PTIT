import { createTestApp, describeDb, resetDb, type TestApp } from './helpers';

describeDb('Cấu hình công khai', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const get = async () => (await t.http().get('/api/approval/v1/public-config').expect(200)).body;

  it('trả hạn kiểm tra đơn, không lộ ngưỡng kiểm tra', async () => {
    expect(await get()).toEqual({ settings: { review_timeout_hours: 24, dispute_sla_hours: 72 } });
  });
});
