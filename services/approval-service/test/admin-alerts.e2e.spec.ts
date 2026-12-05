import { randomUUID } from 'node:crypto';
import type {
  AdminAlertCreatedPayload,
  OrderPlacedPayload,
  SanEvent,
  WithdrawalRequestedPayload,
} from '@san/shared';
import type { Prisma } from '../generated/prisma';
import { OrderChecksService } from '../src/order-checks/order-checks.service';
import { WithdrawalApprovalsService } from '../src/withdrawal-approvals/withdrawal-approvals.service';
import { createTestApp, describeDb, makeUser, resetDb, submitted, type TestApp } from './helpers';

/** Việc chờ admin sinh ra ở approval-service thì báo admin qua admin_alert.created (tài liệu 26) */
describeDb('Báo admin có việc chờ (tài liệu 26)', () => {
  let t: TestApp;
  const buyer = makeUser('Người Mua');
  const owner = makeUser('Chủ Shop');

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => resetDb(t.prisma));

  const run = (fn: (tx: Prisma.TransactionClient) => Promise<void>) => t.prisma.$transaction(fn);
  const payloads = async <T>(type: string) =>
    (await t.prisma.outboxEvent.findMany({ where: { type }, orderBy: { createdAt: 'asc' } })).map(
      (e) => (e.payload as unknown as SanEvent).payload as unknown as T,
    );
  const alerts = () => payloads<AdminAlertCreatedPayload>('admin_alert.created');

  const order = (total: number, paymentMethod: 'COD' | 'VNPAY'): OrderPlacedPayload => ({
    orderId: randomUUID(),
    code: `261206${randomUUID().slice(0, 6).toUpperCase()}`,
    buyer: { userId: buyer.id, name: buyer.name, email: buyer.email },
    paymentMethod,
    total,
    payBefore: paymentMethod === 'COD' ? null : new Date(Date.now() + 15 * 60_000).toISOString(),
    shippingProvince: 'Hà Nội',
    placedAt: new Date().toISOString(),
    buyerHistory: { deliveredOrders: 0, failedCodAt: [], openCodOrders: 0 },
    shopOrders: [
      {
        shopOrderId: randomUUID(),
        code: 'X-1',
        shopId: randomUUID(),
        shopName: 'Shop A',
        ownerId: owner.id,
        subtotal: total,
        shopDiscount: 0,
        platformDiscount: 0,
        shippingFee: 0,
        total,
        items: [{ name: 'Điện thoại', variant: '', price: total, quantity: 1 }],
      },
    ],
  });

  it('đơn COD lớn có dấu hiệu rủi ro bị giữ: phát order_check.held và báo admin FINANCE kèm việc cần kiểm', async () => {
    const p = order(65_083_500, 'COD');
    await run((tx) => t.app.get(OrderChecksService).onPlaced(p, tx));
    const check = await t.prisma.orderCheck.findFirstOrThrow();

    expect(await payloads('order_check.held')).toEqual([
      { orderId: p.orderId, checkId: check.id, deadline: check.deadline!.toISOString() },
    ]);
    const [alert] = await alerts();
    expect(alert).toMatchObject({
      ref: check.id,
      permissions: ['FINANCE'],
      title: `Đơn COD ${p.code} có dấu hiệu rủi ro, cần duyệt`,
      link: `/quan-tri/duyet-don/${check.id}`,
    });
    expect(alert!.content).toContain('65.083.500đ trả khi nhận hàng (COD)');
    expect(alert!.content).toContain('(1) Người mua chưa từng nhận hàng thành công');
  });

  it('đơn nhỏ tự qua: không giữ, không báo admin', async () => {
    await run((tx) => t.app.get(OrderChecksService).onPlaced(order(200_000, 'COD'), tx));
    expect(await payloads('order_check.held')).toEqual([]);
    expect(await alerts()).toEqual([]);
  });

  it('yêu cầu rút tiền: báo admin FINANCE một lần dù nhận trùng sự kiện', async () => {
    const p: WithdrawalRequestedPayload = {
      withdrawalId: randomUUID(),
      owner: {
        type: 'AFFILIATE',
        shopId: null,
        affiliateId: randomUUID(),
        userId: owner.id,
        name: owner.name,
        displayName: 'Minh Review',
      },
      amount: 1_500_000,
      bankAccount: {
        bankName: 'Vietcombank',
        accountNumberMasked: '•••• 6789',
        accountName: 'NGUYEN VAN A',
      },
      balances: { pending: 0, available: 0, locked: 1_500_000 },
      requestedAt: new Date().toISOString(),
    };
    const svc = t.app.get(WithdrawalApprovalsService);
    await run((tx) => svc.onRequested(p, tx));
    await run((tx) => svc.onRequested(p, tx));

    const list = await alerts();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      permissions: ['FINANCE'],
      title: 'Yêu cầu rút tiền mới',
      content: 'Cộng tác viên Minh Review xin rút 1.500.000đ. Kiểm tra rồi duyệt hoặc từ chối.',
      link: '/quan-tri/rut-tien',
    });
  });

  it('hồ sơ mở shop: báo admin MODERATION, mở thẳng hồ sơ cần duyệt', async () => {
    await t.submit(submitted({ shopId: randomUUID(), owner }));
    const approval = await t.prisma.shopApproval.findFirstOrThrow();
    expect(await alerts()).toEqual([
      {
        ref: approval.id,
        permissions: ['MODERATION'],
        title: 'Hồ sơ mở shop mới',
        content: `${owner.name} xin mở shop "Shop Hoa Mai". Xem hồ sơ và duyệt hoặc từ chối.`,
        link: `/quan-tri/duyet-shop/${approval.id}`,
      },
    ]);
  });
});
