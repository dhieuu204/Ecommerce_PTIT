import { randomUUID } from 'node:crypto';
import { ORDER_PLACED, type SanEvent } from '@san/shared';
import type { ProductVariant } from '../generated/prisma';
import { OrderLifecycle, SYSTEM } from '../src/orders/order-lifecycle.service';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;
/** Phí ship cố định mặc định (chưa nối GHN): 30.000đ mỗi đơn con */
const FEE = 30_000;

describeDb('Mã miễn phí vận chuyển (VCH-04)', () => {
  let t: TestApp;
  let buyer: User;
  let seller: User;
  const finance = makeUser('Tài Chính', ['FINANCE']);
  /** Áo (shop A) 200.000đ, tai nghe (shop B) 100.000đ */
  let shirt: ProductVariant;
  let earbuds: ProductVariant;

  beforeAll(async () => {
    t = await createTestApp();
    await t.app.listen(0);
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    buyer = makeUser('Người Mua');
    seller = makeUser('Chủ Shop A');
    const shopA = await makeShop(t.prisma, seller.id, { name: 'Shop A' });
    const shopB = await makeShop(t.prisma, makeUser().id, { name: 'Shop B' });
    shirt = (await makeProduct(t.prisma, shopA.id, { variants: [{ price: 200_000, stock: 5 }] }))
      .variants[0]!;
    earbuds = (await makeProduct(t.prisma, shopB.id, { variants: [{ price: 100_000, stock: 5 }] }))
      .variants[0]!;
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  /** Mã miễn phí vận chuyển, lưu sẵn trong kho của người mua (checkout chỉ tự áp mã đã lưu, VCH-05) */
  const shipVoucher = async (
    data: Partial<{ code: string; value: number; minOrder: number }> = {},
  ) => {
    const v = await t.prisma.voucher.create({
      data: {
        shopId: null,
        code: data.code ?? `FS${Math.floor(Math.random() * 1e6)}`,
        name: 'Miễn phí vận chuyển',
        discountType: 'SHIPPING',
        value: data.value ?? 40_000,
        minOrder: data.minOrder ?? 0,
        quantity: 10,
        perUserLimit: 1,
        startAt: new Date(Date.now() - 3_600_000),
        endAt: new Date(Date.now() + 86_400_000),
        createdBy: randomUUID(),
      },
    });
    await t.prisma.savedVoucher.create({ data: { userId: buyer.id, voucherId: v.id } });
    return v;
  };
  async function addToCart(variantId: string) {
    const res = await t
      .http()
      .post(`${API}/cart/items`)
      .set(auth(buyer))
      .send({ variantId, quantity: 1 });
    expect(res.status).toBe(201);
    return res.body.itemId as string;
  }
  const preview = async (body: object = {}) =>
    t
      .http()
      .post(`${API}/checkout/preview`)
      .set(auth(buyer))
      .send({ itemIds: [await addToCart(shirt.id), await addToCart(earbuds.id)], ...body })
      .expect(201);

  it('chỉ admin tạo được mã miễn phí vận chuyển; shop tạo thì báo lỗi', async () => {
    const body = {
      code: 'FREESHIP30',
      name: 'Miễn phí vận chuyển 30K',
      discountType: 'SHIPPING',
      value: 30_000,
      minOrder: 200_000,
      startAt: new Date(Date.now() + 60_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      quantity: 100,
    };
    const created = await t
      .http()
      .post(`${API}/admin/vouchers`)
      .set(auth(finance))
      .send(body)
      .expect(201);
    expect(created.body).toMatchObject({ discountType: 'SHIPPING', value: 30_000 });
    const bad = await t
      .http()
      .post(`${API}/shops/me/vouchers`)
      .set(auth(seller))
      .send({ ...body, code: 'SHOPSHIP' })
      .expect(400);
    expect(bad.body.details.fields).toHaveProperty('discountType');
  });

  it('tự chọn mã, chia theo phí ship từng đơn con, sàn chịu; đặt hàng ghi lượt và sự kiện', async () => {
    const v = await shipVoucher({ value: 40_000 });
    const p = await preview();
    expect(p.body).toMatchObject({
      shippingVoucher: { code: v.code, discount: 40_000 },
      shippingFee: 2 * FEE,
      shippingDiscount: 40_000,
      total: 300_000 + 2 * FEE - 40_000,
    });
    expect(p.body.shops.map((s: { shippingDiscount: number }) => s.shippingDiscount)).toEqual([
      20_000, 20_000,
    ]);
    expect(p.body.shippingVouchers).toEqual([
      expect.objectContaining({ code: v.code, eligible: true, discount: 40_000 }),
    ]);
    // Mã vận chuyển không xen vào voucher sàn giảm tiền hàng
    expect(p.body.platformVoucher).toBeNull();

    const placed = await t
      .http()
      .post(`${API}/orders`)
      .set(auth(buyer))
      .send({ checkoutId: p.body.checkoutId })
      .expect(201);
    const order = await t.prisma.order.findUniqueOrThrow({
      where: { id: placed.body.orderId },
      include: { shopOrders: true },
    });
    expect(order).toMatchObject({ shippingVoucherCode: v.code, total: 320_000 });
    expect(order.shopOrders.map((s) => s.shippingDiscount).sort()).toEqual([20_000, 20_000]);
    // Phần giảm phí ship của cả đơn không lưu riêng: API cộng từ các đơn con
    const view = await t.http().get(`${API}/orders/${order.id}`).set(auth(buyer)).expect(200);
    expect(view.body).toMatchObject({ shippingDiscount: 40_000, total: 320_000 });
    expect((await t.prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(1);
    const [event] = await t.prisma.outboxEvent.findMany({ where: { type: ORDER_PLACED } });
    const payload = (event!.payload as unknown as SanEvent).payload as {
      shopOrders: Array<{ shippingDiscount: number; total: number; shippingFee: number }>;
    };
    expect(payload.shopOrders.every((s) => s.shippingDiscount === 20_000)).toBe(true);

    // Hủy cả đơn: trả lại lượt dùng mã
    await t.prisma.$transaction((tx) =>
      t.app.get(OrderLifecycle).cancel(tx, order.id, 'ALL', SYSTEM, 'Hủy thử'),
    );
    expect((await t.prisma.voucher.findUniqueOrThrow({ where: { id: v.id } })).usedCount).toBe(0);
  });

  it('không giảm quá tổng phí ship; chưa đạt đơn tối thiểu thì không áp; null = không dùng', async () => {
    await shipVoucher({ code: 'SHIP100', value: 100_000 });
    const capped = await preview();
    expect(capped.body.shippingDiscount).toBe(2 * FEE);
    expect(capped.body.total).toBe(300_000);

    await t.prisma.voucher.updateMany({ data: { minOrder: 500_000 } });
    await t.prisma.cartItem.deleteMany();
    const notYet = await preview();
    expect(notYet.body.shippingVoucher).toBeNull();
    expect(notYet.body.shippingVouchers[0]).toMatchObject({
      eligible: false,
      reason: expect.stringContaining('Mua thêm'),
    });

    await t.prisma.voucher.updateMany({ data: { minOrder: 0 } });
    await t.prisma.cartItem.deleteMany();
    const none = await preview({ shippingVoucherCode: null });
    expect(none.body).toMatchObject({ shippingVoucher: null, shippingDiscount: 0 });
  });

  it('gõ mã vận chuyển vào ô voucher sàn (hoặc ngược lại) thì báo lỗi rõ', async () => {
    await shipVoucher({ code: 'SHIPABC' });
    await t.prisma.voucher.create({
      data: {
        shopId: null,
        code: 'SAN10K',
        name: 'Giảm 10K',
        discountType: 'AMOUNT',
        value: 10_000,
        quantity: 10,
        startAt: new Date(Date.now() - 3_600_000),
        endAt: new Date(Date.now() + 86_400_000),
        createdBy: randomUUID(),
      },
    });
    const res = await preview({ platformVoucherCode: 'SHIPABC', shippingVoucherCode: 'SAN10K' });
    expect(res.body.voucherErrors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'SHIPABC',
          message: expect.stringContaining('vận chuyển'),
        }),
        expect.objectContaining({ code: 'SAN10K', message: expect.stringContaining('không phải') }),
      ]),
    );
  });
});
