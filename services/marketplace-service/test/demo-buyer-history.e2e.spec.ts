import { DEMO_SHOPS, DEMO_USERS } from '@san/shared';
import { seedDemoBuyerHistory } from '../src/scripts/demo-history';
import { makeProduct, makeShop } from './fixtures-p2';
import { createTestApp, describeDb, loadSampleLocations, resetDb, type TestApp } from './helpers';

/** Dữ liệu demo cho luật rủi ro (tài liệu 27): buyer@example.com có sẵn đơn COD đã giao */
describeDb('Lịch sử mua demo của buyer@example.com (tài liệu 27)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    await loadSampleLocations(t);
    for (const shop of Object.values(DEMO_SHOPS).slice(0, 3)) {
      await makeShop(t.prisma, shop.owner.id, { id: shop.id, name: shop.name });
      await makeProduct(t.prisma, shop.id, { variants: [{ price: 8_000_000, stock: 5 }] });
    }
  });

  const completed = () =>
    t.prisma.order.findMany({
      where: { buyerId: DEMO_USERS.buyer.id, shopOrders: { some: { status: 'COMPLETED' } } },
      include: { shopOrders: { include: { items: true } } },
    });

  it('tạo 3 đơn COD đã hoàn tất đủ bước; chạy lại không tạo thêm', async () => {
    await seedDemoBuyerHistory(t.prisma);
    const orders = await completed();
    expect(orders).toHaveLength(3);
    for (const o of orders) {
      expect(o.paymentMethod).toBe('COD');
      expect(o.shopOrders[0]!.items).toHaveLength(1);
      const steps = await t.prisma.orderHistory.findMany({
        where: { shopOrderId: o.shopOrders[0]!.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(steps.map((h) => h.toStatus)).toEqual([
        'TO_CONFIRM',
        'CONFIRMED',
        'SHIPPING',
        'DELIVERED',
        'COMPLETED',
      ]);
      // Cách đây ít nhất 90 ngày
      expect(Date.now() - o.createdAt.getTime()).toBeGreaterThanOrEqual(89 * 86_400_000);
    }
    await seedDemoBuyerHistory(t.prisma);
    expect(await completed()).toHaveLength(3);
  });
});
