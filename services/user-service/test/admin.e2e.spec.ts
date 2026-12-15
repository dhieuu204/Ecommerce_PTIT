import { createTestApp, describeDb, resetDb, signUp, type TestApp } from './helpers';

const API = '/api/user/v1';

describeDb('Admin: người dùng, bộ quyền, khóa tài khoản, nhật ký (ACC-05, ADM-02)', () => {
  let t: TestApp;
  let admin: { accessToken: string; userId: string };
  let user: { accessToken: string; userId: string; cookie: string };
  const asAdmin = () => ({ Authorization: `Bearer ${admin.accessToken}` });

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    const a = await signUp(t, 'admin@san.vn', 'matkhau123', 'Quản Trị');
    await t.prisma.user.update({ where: { id: a.userId }, data: { permissions: ['SYSTEM'] } });
    const res = await t
      .http()
      .post(`${API}/auth/refresh`)
      .set('Cookie', `san_refresh=${a.cookie}`)
      .expect(200);
    admin = { accessToken: res.body.accessToken, userId: a.userId };
    user = await signUp(t, 'binh@gmail.com', 'matkhau123', 'Trần Bình');
  });

  it('người không có bộ quyền SYSTEM → 403', async () => {
    const res = await t
      .http()
      .get(`${API}/admin/users`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
    await t
      .http()
      .get(`${API}/admin/audit-logs`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
  });

  it('mã tài khoản đang hoạt động theo từng đợt (MSG-03), số người dùng (RPT-03)', async () => {
    const locked = await signUp(t, 'khoa@gmail.com', 'matkhau123', 'Bị Khóa');
    await t.prisma.user.update({ where: { id: locked.userId }, data: { status: 'LOCKED' } });
    const ids = (q: string) => t.http().get(`${API}/admin/users/ids${q}`).set(asAdmin());
    const extra = await signUp(t, 'cuong@gmail.com', 'matkhau123', 'Lê Cường');
    const first = (await ids('?limit=1').expect(200)).body.ids as string[];
    expect(first).toHaveLength(1);
    const rest = (await ids(`?limit=10&after=${first[0]}`).expect(200)).body.ids as string[];
    // Thông báo gửi nhóm chỉ cho khách: không có tài khoản quản trị (tài liệu 28)
    expect([...first, ...rest].sort()).toEqual([user.userId, extra.userId].sort());
    await ids('?limit=5000').expect(400);
    await t
      .http()
      .get(`${API}/admin/users/ids`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    const overview = await t.http().get(`${API}/admin/users/overview`).set(asAdmin()).expect(200);
    expect(overview.body).toEqual({ active: 3, locked: 1, newThisWeek: 3 });
  });

  it('danh sách lọc theo tên/email, trạng thái, bộ quyền', async () => {
    const all = await t.http().get(`${API}/admin/users`).set(asAdmin()).expect(200);
    expect(all.body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    const byName = await t.http().get(`${API}/admin/users?q=bÌnh`).set(asAdmin()).expect(200);
    expect(byName.body.items.map((u: { email: string }) => u.email)).toEqual(['binh@gmail.com']);
    const admins = await t
      .http()
      .get(`${API}/admin/users?permission=SYSTEM`)
      .set(asAdmin())
      .expect(200);
    expect(admins.body.total).toBe(1);
    const staff = await t.http().get(`${API}/admin/users?kind=STAFF`).set(asAdmin()).expect(200);
    expect(staff.body.items.map((u: { email: string }) => u.email)).toEqual(['admin@san.vn']);
    const customers = await t
      .http()
      .get(`${API}/admin/users?kind=CUSTOMER`)
      .set(asAdmin())
      .expect(200);
    expect(customers.body.items.map((u: { email: string }) => u.email)).toEqual(['binh@gmail.com']);
    await t.http().get(`${API}/admin/users?status=GIA`).set(asAdmin()).expect(400);
  });

  it('chi tiết: không trả mật khẩu; mã sai → 404', async () => {
    const res = await t.http().get(`${API}/admin/users/${user.userId}`).set(asAdmin()).expect(200);
    expect(res.body).toMatchObject({ email: 'binh@gmail.com', activeSessions: 1 });
    expect(res.body.passwordHash).toBeUndefined();
    await t.http().get(`${API}/admin/users/abc`).set(asAdmin()).expect(404);
  });

  describe('tài khoản nhân viên và bộ quyền (tài liệu 28)', () => {
    const setPerms = (id: string, permissions: string[], reason = 'Phân công') =>
      t
        .http()
        .put(`${API}/admin/users/${id}/permissions`)
        .set(asAdmin())
        .send({ permissions, reason });
    const postStaff = () => t.http().post(`${API}/admin/users/staff`).set(asAdmin());

    async function newStaff(permissions = ['MODERATION']) {
      const res = await t
        .http()
        .post(`${API}/admin/users/staff`)
        .set(asAdmin())
        .send({ email: ' Hoa@San.vn ', fullName: 'Ngô Hoa', permissions, reason: 'Tuyển mới' })
        .expect(201);
      return res.body as { id: string; email: string; inviteSent: boolean };
    }

    it('tạo nhân viên: ACTIVE, chưa có mật khẩu, gửi thư mời, ghi nhật ký; đặt mật khẩu rồi đăng nhập trang quản trị', async () => {
      const staff = await newStaff(['MODERATION', 'SUPPORT']);
      expect(staff).toMatchObject({
        email: 'hoa@san.vn',
        status: 'ACTIVE',
        permissions: ['MODERATION', 'SUPPORT'],
        inviteSent: true,
      });
      const invite = t.mail.sent.find((m) => m.to === 'hoa@san.vn')!;
      expect(invite.text).toContain('/quan-tri/quen-mat-khau?email=hoa%40san.vn');
      const log = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'CREATE_STAFF' } });
      expect(log).toMatchObject({ actorId: admin.userId, targetId: staff.id, reason: 'Tuyển mới' });

      await t.http().post(`${API}/auth/forgot-password`).send({ email: 'hoa@san.vn' }).expect(202);
      await t
        .http()
        .post(`${API}/auth/reset-password`)
        .send({
          email: 'hoa@san.vn',
          code: t.mail.lastCode('hoa@san.vn'),
          newPassword: 'nhanvien123',
        })
        .expect(204);
      await t
        .http()
        .post(`${API}/auth/login`)
        .send({ email: 'hoa@san.vn', password: 'nhanvien123', portal: 'admin' })
        .expect(200);
    });

    it('email đã có tài khoản → 409 EMAIL_TAKEN; thiếu bộ quyền → 400; chỉ SYSTEM được tạo', async () => {
      const taken = await postStaff()
        .send({ email: 'binh@gmail.com', fullName: 'Bình', permissions: ['SUPPORT'], reason: 'x' })
        .expect(409);
      expect(taken.body.code).toBe('EMAIL_TAKEN');
      await postStaff()
        .send({ email: 'moi@san.vn', fullName: 'Mới', permissions: [], reason: 'x' })
        .expect(400);
      await t
        .http()
        .post(`${API}/admin/users/staff`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ email: 'moi@san.vn', fullName: 'Mới', permissions: ['SUPPORT'], reason: 'x' })
        .expect(403);
    });

    it('không cấp quyền cho tài khoản khách → 409 NOT_STAFF', async () => {
      const res = await setPerms(user.userId, ['MODERATION']).expect(409);
      expect(res.body.code).toBe('NOT_STAFF');
    });

    it('sửa quyền nhân viên: ghi nhật ký; bỏ bớt quyền → đăng xuất mọi nơi; không bỏ hết quyền', async () => {
      const staff = await newStaff(['MODERATION', 'SUPPORT']);
      await t.http().post(`${API}/auth/forgot-password`).send({ email: 'hoa@san.vn' });
      await t
        .http()
        .post(`${API}/auth/reset-password`)
        .send({
          email: 'hoa@san.vn',
          code: t.mail.lastCode('hoa@san.vn'),
          newPassword: 'nhanvien123',
        });
      const login = await t
        .http()
        .post(`${API}/auth/login`)
        .send({ email: 'hoa@san.vn', password: 'nhanvien123', portal: 'admin' })
        .expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

      await setPerms(staff.id, ['MODERATION', 'SUPPORT', 'FINANCE']).expect(200);
      await t.http().post(`${API}/auth/refresh`).set('Cookie', cookie).expect(200);
      const log = await t.prisma.auditLog.findFirstOrThrow({
        where: { action: 'SET_PERMISSIONS' },
      });
      expect(log).toMatchObject({
        before: { permissions: ['MODERATION', 'SUPPORT'] },
        after: { permissions: ['MODERATION', 'SUPPORT', 'FINANCE'] },
      });

      await setPerms(staff.id, ['MODERATION']).expect(200);
      await t.http().post(`${API}/auth/refresh`).set('Cookie', cookie).expect(401);

      const empty = await setPerms(staff.id, []).expect(400);
      expect(empty.body.details.fields.permissions).toContain('khóa tài khoản');
    });

    it('không tự bỏ SYSTEM của mình → 409 CANNOT_REMOVE_OWN_SYSTEM', async () => {
      const res = await setPerms(admin.userId, ['MODERATION']).expect(409);
      expect(res.body.code).toBe('CANNOT_REMOVE_OWN_SYSTEM');
      await setPerms(admin.userId, ['SYSTEM', 'FINANCE']).expect(200);
    });

    it('thiếu lý do hoặc bộ quyền lạ → 400', async () => {
      const res = await setPerms(admin.userId, ['SYSTEM'], ' ').expect(400);
      expect(res.body.details.fields.reason).toBe('Vui lòng nhập lý do.');
      await setPerms(admin.userId, ['ADMIN']).expect(400);
    });
  });

  describe('khóa tài khoản', () => {
    const post = (id: string, action: 'lock' | 'unlock', reason = 'Lừa đảo') =>
      t.http().post(`${API}/admin/users/${id}/${action}`).set(asAdmin()).send({ reason });

    it('khóa → đăng xuất mọi nơi, không đăng nhập được; mở khóa → đăng nhập lại được', async () => {
      const locked = await post(user.userId, 'lock').expect(200);
      expect(locked.body).toMatchObject({
        status: 'LOCKED',
        lockReason: 'Lừa đảo',
        activeSessions: 0,
      });
      await t
        .http()
        .post(`${API}/auth/refresh`)
        .set('Cookie', `san_refresh=${user.cookie}`)
        .expect(401);
      const login = () =>
        t
          .http()
          .post(`${API}/auth/login`)
          .send({ email: 'binh@gmail.com', password: 'matkhau123' });
      expect((await login().expect(403)).body.code).toBe('ACCOUNT_LOCKED');

      await post(user.userId, 'lock').expect(409);
      const unlocked = await post(user.userId, 'unlock', 'Đã xác minh').expect(200);
      expect(unlocked.body).toMatchObject({ status: 'ACTIVE', lockReason: null });
      await login().expect(200);
      await post(user.userId, 'unlock').expect(409);

      const actions = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
      expect(actions.map((a) => a.action)).toEqual(['LOCK_USER', 'UNLOCK_USER']);
    });

    it('không tự khóa mình → 409 CANNOT_LOCK_SELF', async () => {
      const res = await post(admin.userId, 'lock').expect(409);
      expect(res.body.code).toBe('CANNOT_LOCK_SELF');
    });
  });

  it('nhật ký thao tác: mới nhất lên đầu, lọc theo hành động', async () => {
    await t
      .http()
      .put(`${API}/admin/users/${admin.userId}/permissions`)
      .set(asAdmin())
      .send({ permissions: ['SYSTEM', 'SUPPORT'], reason: 'Hỗ trợ khách' });
    await t
      .http()
      .post(`${API}/admin/users/${user.userId}/lock`)
      .set(asAdmin())
      .send({ reason: 'Spam' });

    const res = await t.http().get(`${API}/admin/audit-logs`).set(asAdmin()).expect(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((i: { action: string }) => i.action)).toEqual([
      'LOCK_USER',
      'SET_PERMISSIONS',
    ]);
    // QT-25: cột Đối tượng hiện họ tên, không chỉ mã
    const locked = await t.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(res.body.items[0]).toMatchObject({ targetId: user.userId, targetName: locked.fullName });
    const filtered = await t
      .http()
      .get(`${API}/admin/audit-logs?action=SET_PERMISSIONS&actorId=${admin.userId}`)
      .set(asAdmin())
      .expect(200);
    expect(filtered.body.items).toHaveLength(1);
  });
});
