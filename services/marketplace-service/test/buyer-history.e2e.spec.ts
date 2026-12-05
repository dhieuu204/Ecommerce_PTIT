import { ORDER_PLACED, type OrderPlacedPayload, type SanEvent } from '@san/shared';
import type { ProductVariant } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

type User = ReturnType<typeof makeUser>;

/** Lịch sử mua gửi kèm order.placed để approval-service xét rủi ro đơn COD (tài liệu 27) */
describeDb('Lịch sử người mua trong order.placed (tài liệu 27)', () => {
  let t: TestApp;
  let buyer: User;
  let phone: ProductVariant;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    buyer = makeUser('Người Mua');
    const shop = await makeShop(t.prisma, makeUser('Chủ Shop').id);
    phone = (await makeProduct(t.prisma, shop.id, { variants: [{ price: 300_000, stock: 50 }] }))
      .variants[0]!;
  });

  const auth = { Authorization: '' };
  async function place(paymentMethod: 'COD' | 'VNPAY') {
    auth.Authorization = `Bearer ${buyer.token}`;
    const item = await t
      .http()
      .post(`${API}/cart/items`)
      .set(auth)
      .send({ variantId: phone.id, quantity: 1 })
      .expect(201);
    const p = await t
      .http()
      .post(`${API}/checkout/preview`)
      .set(auth)
      .send({ itemIds: [item.body.itemId], paymentMethod })
      .expect(201);
    const res = await t
      .http()
      .post(`${API}/orders`)
      .set(auth)
      .send({ checkoutId: p.body.checkoutId })
      .expect(201);
    return res.body.orderId as string;
  }
  const placed = async () =>
    (
      await t.prisma.outboxEvent.findMany({
        where: { type: ORDER_PLACED },
        orderBy: { createdAt: 'asc' },
      })
    ).map((e) => (e.payload as unknown as SanEvent<typeof ORDER_PLACED>).payload);

  it('đơn COD kèm lịch sử; đơn COD thứ hai thấy đơn thứ nhất đang mở; đơn VNPay không kèm', async () => {
    await place('COD');
    await place('COD');
    await place('VNPAY');
    const [first, second, prepaid] = await placed();
    expect(first!.buyerHistory).toEqual({ deliveredOrders: 0, failedCodAt: [], openCodOrders: 0 });
    expect(second!.buyerHistory).toEqual({ deliveredOrders: 0, failedCodAt: [], openCodOrders: 1 });
    expect((prepaid as OrderPlacedPayload).buyerHistory).toBeUndefined();
  });

  it('đơn đã giao tính vào số đơn đã nhận; đơn COD giao thất bại tính là bỏ đơn', async () => {
    const delivered = await place('COD');
    const failed = await place('COD');
    await t.prisma.shopOrder.updateMany({
      where: { orderId: delivered },
      data: { status: 'COMPLETED' },
    });
    const so = await t.prisma.shopOrder.findFirstOrThrow({ where: { orderId: failed } });
    await t.prisma.shopOrder.update({ where: { id: so.id }, data: { status: 'RETURNING' } });
    await t.prisma.orderHistory.create({
      data: {
        shopOrderId: so.id,
        fromStatus: 'SHIPPING',
        toStatus: 'RETURNING',
        actorType: 'SYSTEM',
      },
    });
    await place('COD');
    const last = (await placed()).at(-1)!;
    expect(last.buyerHistory).toMatchObject({ deliveredOrders: 1, openCodOrders: 0 });
    expect(last.buyerHistory!.failedCodAt).toHaveLength(1);
  });
});
