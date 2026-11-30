import { createTestApp, describeDb, resetDb, type TestApp } from './helpers';

describeDb('Cấu hình công khai', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const get = async () => (await t.http().get('/api/user/v1/public-config').expect(200)).body;

  it('trả giới hạn mã email và sổ địa chỉ', async () => {
    expect(await get()).toEqual({
      limits: {
        codeTtlMinutes: 10,
        codeMaxAttempts: 5,
        resendCooldownSeconds: 60,
        maxAddresses: 10,
      },
    });
  });
});
