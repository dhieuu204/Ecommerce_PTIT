import { randomUUID } from 'node:crypto';
import {
  ADMIN_ALERT_CREATED,
  NOTIFICATION_CREATED,
  type AdminAlertCreatedPayload,
  type SanEvent,
} from '@san/shared';
import { Notifier } from '../src/notifications/notifier.service';
import { OrderLifecycle } from '../src/orders/order-lifecycle.service';
import type { ProductVariant, Shop } from '../generated/prisma';
import { makeProduct, makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';
import { resetRealtime } from './rt-fixtures';

type User = ReturnType<typeof makeUser>;

/** Bộ thông báo đầy đủ (docs/phan-tich/26-quyet-dinh-thong-bao-day-du.md) */
describeDb('Bộ thông báo đầy đủ (tài liệu 26)', () => {
  let t: TestApp;
  let buyer: User;
  let seller: User;
  let shop: Shop;
  let phone: { product: { id: string }; variants: ProductVariant[] };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    await resetRealtime(t.prisma);
    buyer = makeUser('Người Mua');
    seller = makeUser('Chủ Shop');
    shop = await makeShop(t.prisma, seller.id, { name: 'Shop Điện Thoại' });
    phone = await makeProduct(t.prisma, shop.id, {
      name: 'Điện thoại A',
      variants: [{ price: 200_000, stock: 6 }],
    });
  });

  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  const notes = (userId: string) =>
    t.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
  const outbox = async <T>(type: string) =>
    (await t.prisma.outboxEvent.findMany({ where: { type }, orderBy: { createdAt: 'asc' } })).map(
      (e) => (e.payload as unknown as SanEvent).payload as unknown as T,
    );

  /** Đặt `quantity` máy, trả trước (VNPay) hoặc COD */
  async function place(quantity: number, paymentMethod: 'VNPAY' | 'COD' = 'VNPAY') {
    const item = await t
      .http()
      .post(`${API}/cart/items`)
      .set(auth(buyer))
      .send({ variantId: phone.variants[0]!.id, quantity })
      .expect(201);
    const p = await t
      .http()
      .post(`${API}/checkout/preview`)
      .set(auth(buyer))
      .send({ itemIds: [item.body.itemId], paymentMethod })
      .expect(201);
    const res = await t
      .http()
      .post(`${API}/orders`)
      .set(auth(buyer))
      .send({ checkoutId: p.body.checkoutId })
      .expect(201);
    return t.prisma.order.findUniqueOrThrow({
      where: { id: res.body.orderId as string },
      include: { shopOrders: true },
    });
  }

  it('đặt hàng: người mua nhận ORDER_PLACED (email, nhóm Đơn mua); trả VNPay xong nhận biên nhận', async () => {
    const order = await place(1);
    const [placedNote] = await notes(buyer.id);
    expect(placedNote).toMatchObject({
      type: 'ORDER_PLACED',
      // Đơn VNPay vừa đặt chưa trả tiền: chưa báo "thành công"
      title: `Đơn ${order.code} đang chờ thanh toán`,
      link: `/tai-khoan/don-mua/${order.id}`,
    });
    expect(placedNote!.content).toContain('từ Shop Điện Thoại');
    expect(placedNote!.content).toContain('thanh toán qua VNPay');

    await t.prisma.$transaction((tx) =>
      t.app.get(OrderLifecycle).markPaid(tx, {
        orderId: order.id,
        paymentId: randomUUID(),
        amount: order.total,
        paidAt: new Date().toISOString(),
        shopOrders: order.shopOrders.map((so) => ({
          shopOrderId: so.id,
          platformFeeRate: 500,
          platformFee: 10_000,
          sellerAmount: so.subtotal - 10_000,
        })),
      }),
    );
    expect((await notes(buyer.id)).map((n) => n.type)).toEqual([
      'ORDER_PLACED',
      'PAYMENT_SUCCEEDED',
    ]);
    const events = await outbox<{ type: string; email: boolean; group?: string }>(
      NOTIFICATION_CREATED,
    );
    expect(events.filter((e) => e.type !== 'SHOP_ORDER_NEW')).toEqual([
      expect.objectContaining({ type: 'ORDER_PLACED', email: true, group: 'BUYER' }),
      expect.objectContaining({ type: 'PAYMENT_SUCCEEDED', email: true, group: 'BUYER' }),
    ]);
  });

  it('sắp hết hàng: báo shop đúng một lần khi vừa chạm ngưỡng; tắt ngưỡng thì không báo', async () => {
    await t.prisma.shop.update({ where: { id: shop.id }, data: { lowStockThreshold: 3 } });
    const cod = await place(2, 'COD'); // 6 → 4: chưa chạm
    // Đơn COD: đặt xong là thành công
    expect((await notes(buyer.id)).find((n) => n.type === 'ORDER_PLACED')).toMatchObject({
      title: `Đặt hàng thành công: đơn ${cod.code}`,
    });
    expect((await notes(seller.id)).filter((n) => n.type === 'SHOP_LOW_STOCK')).toHaveLength(0);
    await place(1, 'COD'); // 4 → 3: vừa chạm ngưỡng
    await place(1, 'COD'); // 3 → 2: đã dưới ngưỡng, không báo lại
    const low = (await notes(seller.id)).filter((n) => n.type === 'SHOP_LOW_STOCK');
    expect(low).toHaveLength(1);
    expect(low[0]).toMatchObject({
      title: 'Sản phẩm sắp hết hàng',
      link: `/kenh-nguoi-ban/san-pham/${phone.product.id}`,
    });
    expect(low[0]!.content).toContain('chỉ còn 3 sản phẩm (ngưỡng báo 3)');
  });

  it('chủ shop đặt và xóa ngưỡng qua API cài đặt bán hàng', async () => {
    const set = await t
      .http()
      .patch(`${API}/shops/me`)
      .set(auth(seller))
      .send({ lowStockThreshold: 5 })
      .expect(200);
    expect(set.body.shop.lowStockThreshold).toBe(5);
    await t
      .http()
      .patch(`${API}/shops/me`)
      .set(auth(seller))
      .send({ lowStockThreshold: 0 })
      .expect(400);
    const off = await t
      .http()
      .patch(`${API}/shops/me`)
      .set(auth(seller))
      .send({ lowStockThreshold: null })
      .expect(200);
    expect(off.body.shop.lowStockThreshold).toBeNull();
  });

  it('đơn bị giữ chờ duyệt, tiền vào ví, ví bị điều chỉnh: báo đúng người, đúng trang', async () => {
    const order = await place(1);
    const so = order.shopOrders[0]!;
    const notifier = t.app.get(Notifier);
    await t.prisma.$transaction(async (tx) => {
      await notifier.orderUnderReview(tx, {
        orderId: order.id,
        checkId: randomUUID(),
        deadline: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
      await notifier.earningsReleased(tx, {
        shopOrderId: so.id,
        shopOrderCode: so.code,
        shopId: shop.id,
        sellerAmount: 190_000,
        affiliate: null,
        releasedAt: new Date().toISOString(),
      });
      await notifier.walletAdjusted(tx, {
        adjustmentId: randomUUID(),
        owner: { type: 'SHOP', shopId: shop.id },
        amount: -50_000,
        reason: `Bồi thường người mua (đơn ${so.code})`,
        at: new Date().toISOString(),
      });
    });
    const review = (await notes(buyer.id)).find((n) => n.type === 'ORDER_UNDER_REVIEW');
    expect(review).toMatchObject({
      title: `Đơn ${order.code} đang được kiểm tra`,
      link: `/tai-khoan/don-mua/${order.id}`,
    });
    const mine = (await notes(seller.id)).filter((n) => n.type !== 'SHOP_ORDER_NEW');
    expect(mine.map((n) => [n.type, n.link])).toEqual([
      ['SHOP_EARNING_RELEASED', '/kenh-nguoi-ban/tai-chinh'],
      ['SHOP_WALLET_ADJUSTED', '/kenh-nguoi-ban/tai-chinh'],
    ]);
    expect(mine[0]!.content).toBe(
      `190.000đ của đơn ${so.code} đã vào số dư khả dụng, rút được ngay.`,
    );
    expect(mine[1]).toMatchObject({ title: 'Ví bị trừ tiền' });
    expect(mine[1]!.content).toContain('trừ 50.000đ khỏi số dư khả dụng');
  });

  it('shop đề xuất thương hiệu: báo admin kiểm duyệt', async () => {
    await t
      .http()
      .post(`${API}/shops/me/brands`)
      .set(auth(seller))
      .send({ name: 'Hãng Mới Toanh' })
      .expect(201);
    const [alert] = await outbox<AdminAlertCreatedPayload>(ADMIN_ALERT_CREATED);
    expect(alert).toMatchObject({
      permissions: ['MODERATION'],
      title: 'Shop đề xuất thương hiệu "Hãng Mới Toanh"',
      link: '/quan-tri/thuong-hieu',
    });
  });
});
