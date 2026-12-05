import { randomUUID } from 'node:crypto';
import type { AdminAlertCreatedPayload, NotificationCreatedPayload, Permission } from '@san/shared';
import { NotificationMailEvents } from '../src/notification-mail/notification-mail.events';
import { createTestApp, describeDb, resetDb, type TestApp } from './helpers';

describeDb('Email cho thông báo quan trọng (P6, MSG-02: nhận notification.created)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    t.mail.sent = [];
    t.mail.fail = false;
  });

  const user = (status: 'ACTIVE' | 'LOCKED' | 'UNVERIFIED' = 'ACTIVE') =>
    t.prisma.user.create({
      data: {
        email: `nguoi${Math.floor(Math.random() * 1e6)}@gmail.com`,
        fullName: 'Người Mua',
        status,
      },
    });
  const payload = (userId: string, over: Partial<NotificationCreatedPayload> = {}) => ({
    notificationId: randomUUID(),
    userId,
    type: 'ORDER_DELIVERED',
    title: 'Giao hàng thành công',
    content: 'Đơn 261021ABC123-1 của Shop A đã được giao tới bạn.',
    link: '/tai-khoan/don-mua/abc',
    email: true,
    createdAt: new Date().toISOString(),
    ...over,
  });
  const handle = (p: NotificationCreatedPayload) =>
    t.prisma.$transaction((tx) => t.app.get(NotificationMailEvents).handle(p, tx));

  it('email = true, tài khoản hoạt động: gửi mail có tiêu đề, nội dung, nút mở trang trên web', async () => {
    const u = await user();
    expect(await handle(payload(u.id))).toBe(true);
    expect(t.mail.sent).toHaveLength(1);
    const mail = t.mail.sent[0]!;
    expect(mail).toMatchObject({ to: u.email, subject: 'Giao hàng thành công' });
    expect(mail.text).toContain('Đơn 261021ABC123-1 của Shop A đã được giao tới bạn.');
    expect(mail.text).toContain('http://localhost:5173/tai-khoan/don-mua/abc');
    expect(mail.html).toContain('href="http://localhost:5173/tai-khoan/don-mua/abc"');
    expect(mail.html).toContain('Xem chi tiết');
  });

  it('email = false thì không gửi', async () => {
    const u = await user();
    expect(await handle(payload(u.id, { email: false, type: 'ORDER_CONFIRMED' }))).toBe(false);
    expect(t.mail.sent).toHaveLength(0);
  });

  it('tài khoản bị khóa, chưa xác minh hoặc không có thì không gửi', async () => {
    const locked = await user('LOCKED');
    const unverified = await user('UNVERIFIED');
    expect(await handle(payload(locked.id))).toBe(false);
    expect(await handle(payload(unverified.id))).toBe(false);
    expect(await handle(payload(randomUUID()))).toBe(false);
    expect(t.mail.sent).toHaveLength(0);
  });

  it('nội dung có ký tự HTML được thoát; không có đường dẫn thì không có nút', async () => {
    const u = await user();
    await handle(payload(u.id, { content: 'Lý do: <b>sai</b> & "khác"', link: null }));
    const mail = t.mail.sent[0]!;
    expect(mail.html).toContain('&#60;b&#62;sai&#60;/b&#62; &#38; &#34;khác&#34;');
    expect(mail.html).not.toContain('Xem chi tiết');
    expect(mail.text).not.toContain('Xem chi tiết');
  });

  it('gửi lỗi thì ném lỗi để sự kiện được thử lại', async () => {
    const u = await user();
    t.mail.fail = true;
    await expect(handle(payload(u.id))).rejects.toThrow('SMTP lỗi');
  });

  it('người nhận tắt nhóm email của thông báo thì không gửi; nhóm khác vẫn gửi (tài liệu 26)', async () => {
    const u = await user();
    await t.prisma.user.update({ where: { id: u.id }, data: { mutedEmailGroups: ['BUYER'] } });
    expect(await handle(payload(u.id, { group: 'BUYER' }))).toBe(false);
    expect(await handle(payload(u.id, { group: 'SELLER', title: 'Có đơn hàng mới' }))).toBe(true);
    expect(t.mail.sent.map((m) => m.subject)).toEqual(['Có đơn hàng mới']);
    // Tin cũ không có nhóm: vẫn gửi
    expect(await handle(payload(u.id))).toBe(true);
  });

  describe('việc chờ admin (admin_alert.created)', () => {
    const admin = (email: string, permissions: Permission[], over: object = {}) =>
      t.prisma.user.create({
        data: { email, fullName: 'Admin', status: 'ACTIVE', permissions, ...over },
      });
    const alert = (over: Partial<AdminAlertCreatedPayload> = {}): AdminAlertCreatedPayload => ({
      ref: randomUUID(),
      permissions: ['FINANCE'],
      title: 'Đơn 261206ABC cần duyệt',
      content: 'Đơn 261206ABC của Người Mua, 35.083.500đ (COD), bị giữ lại vì đơn COD lớn.',
      link: '/quan-tri/duyet-don/abc',
      ...over,
    });
    const handleAlert = (p: AdminAlertCreatedPayload) =>
      t.prisma.$transaction((tx) => t.app.get(NotificationMailEvents).handleAdminAlert(p, tx));

    it('gửi mỗi admin đang hoạt động có bộ quyền một thư; bỏ người khóa, người tắt nhóm Quản trị, người khác quyền', async () => {
      await admin('taichinh@san.vn', ['FINANCE']);
      await admin('hotro-taichinh@san.vn', ['SUPPORT', 'FINANCE']);
      await admin('kiemduyet@san.vn', ['MODERATION']);
      await admin('khoa@san.vn', ['FINANCE'], { status: 'LOCKED' });
      await admin('tat@san.vn', ['FINANCE'], { mutedEmailGroups: ['ADMIN'] });
      expect(await handleAlert(alert())).toBe(2);
      expect(t.mail.sent.map((m) => m.to).sort()).toEqual([
        'hotro-taichinh@san.vn',
        'taichinh@san.vn',
      ]);
      const mail = t.mail.sent[0]!;
      expect(mail.subject).toBe('Đơn 261206ABC cần duyệt');
      expect(mail.html).toContain('href="http://localhost:5173/quan-tri/duyet-don/abc"');
      expect(mail.html).toContain('Mở trang xử lý');
      expect(mail.text).toContain('bộ quyền quản trị Tài chính');
    });

    it('việc cho nhiều bộ quyền: admin có một trong các bộ là nhận', async () => {
      await admin('hotro@san.vn', ['SUPPORT']);
      await admin('taichinh@san.vn', ['FINANCE']);
      expect(await handleAlert(alert({ permissions: ['SUPPORT', 'FINANCE'] }))).toBe(2);
    });

    it('không có admin nào nhận thì bỏ qua, không lỗi; gửi lỗi cho tất cả thì ném lỗi để thử lại', async () => {
      expect(await handleAlert(alert())).toBe(0);
      await admin('taichinh@san.vn', ['FINANCE']);
      t.mail.fail = true;
      await expect(handleAlert(alert())).rejects.toThrow('SMTP lỗi');
    });
  });
});
