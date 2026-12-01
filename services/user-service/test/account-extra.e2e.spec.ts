import { randomUUID } from 'node:crypto';
import { USER_PROFILE_UPDATED, type SanEvent } from '@san/shared';
import { createTestApp, describeDb, refreshCookie, resetDb, signUp, type TestApp } from './helpers';

const API = '/api/user/v1';

describeDb('Ảnh đại diện, đổi email (ACC-06, ACC-07)', () => {
  let t: TestApp;
  let token: string;
  let userId: string;
  let cookie: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const avatar = (id = userId) =>
    `http://localhost:9000/san-public/avatars/${id}/${randomUUID()}.webp`;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    t.mail.sent = [];
    ({ accessToken: token, userId, cookie } = await signUp(t));
  });

  describe('ảnh đại diện', () => {
    const events = async () =>
      (await t.prisma.outboxEvent.findMany({ where: { type: USER_PROFILE_UPDATED } })).map(
        (e) => (e.payload as unknown as SanEvent<typeof USER_PROFILE_UPDATED>).payload,
      );

    it('đặt, gỡ ảnh; báo marketplace khi đổi ảnh hoặc tên, không báo khi đổi thứ khác', async () => {
      const url = avatar();
      const res = await t
        .http()
        .patch(`${API}/me`)
        .set(auth())
        .send({ avatarUrl: url })
        .expect(200);
      expect(res.body.avatarUrl).toBe(url);
      await t.http().patch(`${API}/me`).set(auth()).send({ phone: '0912345678' }).expect(200);
      await t.http().patch(`${API}/me`).set(auth()).send({ avatarUrl: null }).expect(200);
      await t.http().patch(`${API}/me`).set(auth()).send({ fullName: 'Tên Mới' }).expect(200);
      const list = await events();
      expect(list.map((e) => [e.avatarUrl, e.fullName])).toEqual([
        [url, 'Nguyễn Văn An'],
        [null, 'Nguyễn Văn An'],
        [null, 'Tên Mới'],
      ]);
      // Phiên bản tăng dần để marketplace bỏ sự kiện cũ tới sau
      const versions = list.map((e) => e.version as number);
      expect([...versions].sort((a, b) => a - b)).toEqual(versions);

      // Làm mới phiên: kết quả đăng nhập mang ảnh
      await t.http().patch(`${API}/me`).set(auth()).send({ avatarUrl: url }).expect(200);
      const refreshed = await t
        .http()
        .post(`${API}/auth/refresh`)
        .set('Cookie', `san_refresh=${cookie}`)
        .expect(200);
      expect(refreshed.body.user.avatarUrl).toBe(url);
    });

    it('chỉ nhận ảnh chính mình tải lên kho ảnh của sàn', async () => {
      for (const bad of [
        avatar(randomUUID()),
        'https://evil.example/san-public/avatars/x.webp',
        `http://localhost:9000/san-public/avatars/${userId}/../x.webp`,
        `http://localhost:9000/san-public/banners/${randomUUID()}.webp`,
      ]) {
        const res = await t.http().patch(`${API}/me`).set(auth()).send({ avatarUrl: bad });
        expect([res.status, res.body.code]).toEqual([400, 'INVALID_AVATAR']);
      }
      expect(await events()).toEqual([]);
    });
  });

  describe('đổi email', () => {
    const start = (body: object = { newEmail: 'moi@gmail.com', password: 'matkhau123' }) =>
      t.http().post(`${API}/me/email`).set(auth()).send(body);
    const confirm = (oldCode: string, newCode: string) =>
      t.http().post(`${API}/me/email/confirm`).set(auth()).send({ oldCode, newCode });
    const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

    it('gửi mã tới cả email cũ và mới; đủ hai mã thì đổi, đăng xuất máy khác, báo về email cũ', async () => {
      const other = await t
        .http()
        .post(`${API}/auth/login`)
        .send({ email: 'an@gmail.com', password: 'matkhau123' })
        .expect(200);
      const res = await start({ newEmail: '  MOI@Gmail.com ', password: 'matkhau123' }).expect(200);
      expect(res.body).toMatchObject({ email: 'an@gmail.com', pendingEmail: 'moi@gmail.com' });
      const oldCode = t.mail.lastCode('an@gmail.com');
      const newCode = t.mail.lastCode('moi@gmail.com');
      expect(oldCode).not.toBe(newCode);
      expect(t.mail.sent[t.mail.sent.length - 2]!.text).toContain('mo***@gmail.com');

      const done = await confirm(oldCode, newCode).expect(200);
      expect(done.body).toMatchObject({ email: 'moi@gmail.com', pendingEmail: null });
      expect(t.mail.sent.at(-1)).toMatchObject({
        to: 'an@gmail.com',
        subject: 'Email đăng nhập của bạn đã đổi',
      });
      // Máy khác bị đăng xuất, đăng nhập bằng email mới được
      await t
        .http()
        .post(`${API}/auth/refresh`)
        .set('Cookie', `san_refresh=${refreshCookie(other)}`)
        .expect(401);
      await t
        .http()
        .post(`${API}/auth/login`)
        .send({ email: 'moi@gmail.com', password: 'matkhau123' })
        .expect(200);
      await confirm(oldCode, newCode).expect(409);
    });

    it('sai một mã: báo đúng ô, mã đúng vẫn dùng lại được; sai đủ 5 lần phải gửi lại', async () => {
      await start().expect(200);
      const oldCode = t.mail.lastCode('an@gmail.com');
      const newCode = t.mail.lastCode('moi@gmail.com');
      const bad = await confirm(oldCode, wrong(newCode)).expect(400);
      expect(bad.body.code).toBe('CODE_INVALID');
      expect(Object.keys(bad.body.details.fields)).toEqual(['newCode']);
      expect(bad.body.details.fields.newCode).toContain('còn 4 lần');
      for (let i = 0; i < 4; i++) await confirm(oldCode, wrong(newCode)).expect(400);
      const locked = await confirm(oldCode, newCode).expect(400);
      expect(locked.body.details.fields.newCode).toContain('gửi lại');
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: userId } })).email).toBe(
        'an@gmail.com',
      );
    });

    it('chặn: sai mật khẩu, email đã có người dùng, trùng email hiện tại, gửi lại quá nhanh', async () => {
      expect((await start({ newEmail: 'moi@gmail.com', password: 'sai' })).body.code).toBe(
        'WRONG_PASSWORD',
      );
      expect((await start({ newEmail: 'moi@gmail.com' })).body.code).toBe('WRONG_PASSWORD');
      await signUp(t, 'da.co@gmail.com');
      const taken = await start({ newEmail: 'da.co@gmail.com', password: 'matkhau123' });
      expect([taken.status, taken.body.code]).toEqual([409, 'EMAIL_TAKEN']);
      const same = await start({ newEmail: 'an@gmail.com', password: 'matkhau123' });
      expect(same.body.details.fields).toHaveProperty('newEmail');
      await start().expect(200);
      const again = await start().expect(429);
      expect(again.body.code).toBe('RESEND_TOO_SOON');
      expect(again.body.details.retryAfter).toBeGreaterThan(0);
      await start({ newEmail: 'abc', password: 'matkhau123' }).expect(400);
    });

    it('có người đăng ký email mới trong lúc chờ mã: không đổi, báo email đã có người dùng', async () => {
      await start().expect(200);
      const oldCode = t.mail.lastCode('an@gmail.com');
      const newCode = t.mail.lastCode('moi@gmail.com');
      await signUp(t, 'moi@gmail.com');
      const res = await confirm(oldCode, newCode).expect(409);
      expect(res.body.code).toBe('EMAIL_TAKEN');
    });

    it('bỏ yêu cầu: xóa email chờ và mã; nhập mã cũ thì báo chưa có yêu cầu', async () => {
      await start().expect(200);
      const oldCode = t.mail.lastCode('an@gmail.com');
      const newCode = t.mail.lastCode('moi@gmail.com');
      const res = await t.http().delete(`${API}/me/email`).set(auth()).expect(200);
      expect(res.body.pendingEmail).toBeNull();
      expect((await confirm(oldCode, newCode).expect(409)).body.code).toBe('NO_PENDING_EMAIL');
    });

    it('tài khoản chỉ có Google không cần mật khẩu', async () => {
      await t.prisma.user.update({ where: { id: userId }, data: { passwordHash: null } });
      await start({ newEmail: 'moi@gmail.com' }).expect(200);
    });
  });
});
