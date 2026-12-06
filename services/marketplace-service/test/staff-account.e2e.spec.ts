import { randomUUID } from 'node:crypto';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, PICKUP, resetDb, type TestApp } from './helpers';

/** Tài khoản quản trị là tài khoản nhân viên riêng (tài liệu 28): không mua, không mở shop, không làm CTV, không chat với shop */
describeDb('Tài khoản quản trị không mua bán (tài liệu 28)', () => {
  let t: TestApp;
  const staff = makeUser('Nhân Viên', ['SUPPORT']);
  const buyer = makeUser('Người Mua');
  let shopId: string;
  let variantId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    const shop = await makeShop(t.prisma, randomUUID());
    shopId = shop.id;
    const product = await makeProduct(t.prisma, shop.id, { variants: [{ price: 100_000 }] });
    variantId = product.variants[0]!.id;
  });

  const post = (path: string, body: object, user = staff) =>
    t
      .http()
      .post(`${API}${path}`)
      .set('Authorization', `Bearer ${user.token}`)
      .set('Idempotency-Key', randomUUID())
      .send(body);

  it('giỏ, xem trước, đặt hàng, mở shop, đăng ký CTV, mở chat → 403 STAFF_ACCOUNT', async () => {
    const calls = [
      () => post('/cart/items', { variantId, quantity: 1 }),
      () => post('/checkout/preview', { itemIds: [randomUUID()] }),
      () => post('/orders', { checkoutId: randomUUID() }),
      () =>
        post('/shops/me/applications', {
          name: 'Shop Nhân Viên',
          description: 'Thử',
          logoUrl: `http://localhost:9000/san-public/shop-logos/${staff.id}/a.png`,
          phone: '0912345678',
          pickupAddress: PICKUP,
          bankAccount: { bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'a' },
        }),
      () =>
        post('/affiliates/me/application', {
          displayName: 'Nhân Viên',
          channels: ['https://www.tiktok.com/@nhanvien'],
          phone: '0912345678',
          bankAccount: { bankName: 'Vietcombank', accountNumber: '0123456789', accountName: 'a' },
        }),
      () => post('/conversations', { shopId }),
    ];
    for (const call of calls) {
      const res = await call().expect(403);
      expect(res.body.code).toBe('STAFF_ACCOUNT');
    }
    expect(await t.prisma.cartItem.count()).toBe(0);
    expect(await t.prisma.conversation.count()).toBe(0);
  });

  it('tài khoản khách vẫn thêm giỏ và mở chat bình thường', async () => {
    await post('/cart/items', { variantId, quantity: 1 }, buyer).expect(201);
    await post('/conversations', { shopId }, buyer).expect(200);
  });
});
