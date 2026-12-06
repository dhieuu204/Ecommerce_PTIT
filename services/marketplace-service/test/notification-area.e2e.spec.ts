import { randomUUID } from 'node:crypto';
import { notificationArea } from '../src/notifications/notification-types';
import { NotificationsService } from '../src/notifications/notifications.service';
import { Notifier } from '../src/notifications/notifier.service';
import { makeShop } from './fixtures-p2';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

/** Chuông thông báo tách theo khu: mua hàng, Kênh người bán, Cộng tác viên (tài liệu 28) */
describeDb('Thông báo theo khu (tài liệu 28)', () => {
  let t: TestApp;
  const user = makeUser('Chủ Shop Kiêm CTV');
  const auth = { Authorization: `Bearer ${user.token}` };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const notify = (input: Parameters<NotificationsService['notify']>[1]) =>
    t.prisma.$transaction((tx) => t.app.get(NotificationsService).notify(tx, input));
  const areaOf = async (type: string) =>
    (await t.prisma.notification.findFirstOrThrow({ where: { userId: user.id, type } })).area;

  it('khu mặc định theo loại; kết quả duyệt hồ sơ CTV ở khu mua hàng', () => {
    expect(notificationArea('ORDER_DELIVERED')).toBe('BUYER');
    expect(notificationArea('SHOP_ORDER_NEW')).toBe('SELLER');
    expect(notificationArea('AFFILIATE_ORDER')).toBe('AFFILIATE');
    expect(notificationArea('AFFILIATE_APPROVED')).toBe('BUYER');
    expect(notificationArea('AFFILIATE_REJECTED')).toBe('BUYER');
    expect(notificationArea('ANNOUNCEMENT')).toBe('BUYER');
  });

  it('rút tiền theo chủ ví; hồ sơ mở shop ở khu mua hàng, đổi thông tin shop ở Kênh người bán', async () => {
    const notifier = t.app.get(Notifier);
    await t.prisma.$transaction((tx) =>
      notifier.withdrawal(tx, {
        withdrawalId: randomUUID(),
        owner: {
          type: 'AFFILIATE',
          shopId: null,
          affiliateId: randomUUID(),
          userId: user.id,
          name: 'CTV',
          displayName: 'CTV',
        },
        amount: 500_000,
        status: 'PAID',
        reason: null,
        updatedAt: new Date().toISOString(),
      }),
    );
    expect(await areaOf('WITHDRAWAL_PAID')).toBe('AFFILIATE');

    const shop = await makeShop(t.prisma, user.id);
    await t.prisma.$transaction((tx) =>
      notifier.shopApplication(tx, shop.id, 'REGISTER', 'APPROVED', shop.name!, null),
    );
    expect(await areaOf('SHOP_APPROVED')).toBe('BUYER');
  });

  it('API lọc theo khu: danh sách, số chưa đọc, đọc hết chỉ của khu đó', async () => {
    await notify({ userId: user.id, type: 'ORDER_DELIVERED', title: 'Mua', content: 'a' });
    await notify({ userId: user.id, type: 'SHOP_ORDER_NEW', title: 'Bán 1', content: 'b' });
    await notify({ userId: user.id, type: 'SHOP_LOW_STOCK', title: 'Bán 2', content: 'c' });
    await notify({ userId: user.id, type: 'AFFILIATE_ORDER', title: 'CTV', content: 'd' });
    await notify({
      userId: user.id,
      type: 'CHAT_MESSAGE',
      title: 'Chat khách',
      content: 'e',
      area: 'SELLER',
    });

    const list = await t.http().get(`${API}/me/notifications?area=SELLER`).set(auth).expect(200);
    expect(list.body.items.map((n: { title: string }) => n.title).sort()).toEqual([
      'Bán 1',
      'Bán 2',
      'Chat khách',
    ]);
    expect(list.body.items[0].area).toBe('SELLER');

    const count = (area?: string) =>
      t
        .http()
        .get(`${API}/me/notifications/unread-count${area ? `?area=${area}` : ''}`)
        .set(auth)
        .expect(200)
        .then((r) => r.body.count as number);
    expect(await count('BUYER')).toBe(1);
    expect(await count('SELLER')).toBe(3);
    expect(await count('AFFILIATE')).toBe(1);
    expect(await count()).toBe(5);

    await t.http().post(`${API}/me/notifications/read-all?area=SELLER`).set(auth).expect(200);
    expect(await count('SELLER')).toBe(0);
    expect(await count('BUYER')).toBe(1);

    // Đọc một thông báo: trả số chưa đọc của khu chứa nó
    const buyerNote = await t.prisma.notification.findFirstOrThrow({
      where: { userId: user.id, area: 'AFFILIATE' },
    });
    const read = await t
      .http()
      .post(`${API}/me/notifications/${buyerNote.id}/read`)
      .set(auth)
      .expect(200);
    expect(read.body.count).toBe(0);

    await t.http().get(`${API}/me/notifications?area=KHAC`).set(auth).expect(400);
  });
});
