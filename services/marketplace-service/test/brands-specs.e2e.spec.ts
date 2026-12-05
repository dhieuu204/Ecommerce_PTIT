import { ensureDefaultBrands } from '../src/brands/default-brands';
import { CatalogSetup } from '../src/catalog/catalog-setup.service';
import {
  createProduct,
  createShop,
  loadCategories,
  simpleBody,
  type TestUser,
} from './catalog-fixtures';
import { API, createTestApp, describeDb, makeUser, resetDb, type TestApp } from './helpers';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(100),
]);
const LOGO = 'http://localhost:9000/san-public/catalog/logo.webp';

describeDb('Thương hiệu và thông số (CAT-05, CAT-06)', () => {
  let t: TestApp;
  let admin: TestUser;
  let seller: TestUser;
  let other: TestUser;
  let cat: (slug: string) => string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    cat = await loadCategories(t);
    admin = makeUser('Kiểm Duyệt', ['MODERATION']);
    seller = makeUser('Nguyễn Văn An');
    other = makeUser('Trần Thị Bình');
    await createShop(t, seller, 'ACTIVE', 'Shop Táo Xanh');
    await createShop(t, other, 'ACTIVE', 'Shop Điện Máy');
  });

  const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });
  const post = (path: string, u: TestUser, body: object) =>
    t.http().post(`${API}${path}`).set(auth(u)).send(body);
  const patch = (path: string, u: TestUser, body: object) =>
    t.http().patch(`${API}${path}`).set(auth(u)).send(body);
  const get = (path: string, query: object = {}, u?: TestUser) => {
    const req = t.http().get(`${API}${path}`).query(query);
    return u ? req.set(auth(u)) : req;
  };
  const makeBrand = async (name: string, extra: object = {}) =>
    (await post('/admin/brands', admin, { name, ...extra }).expect(201)).body as {
      id: string;
      slug: string;
    };
  const audits = (action: string) => t.prisma.auditLog.findMany({ where: { action } });
  /** Chọn thông số trên đường dẫn */
  const pick = (selection: object) => ({ specs: JSON.stringify(selection) });

  describe('admin quản lý thương hiệu', () => {
    it('cần bộ quyền MODERATION; danh sách công khai chỉ có hãng đang dùng', async () => {
      await get('/admin/brands').expect(401);
      for (const u of [makeUser('Người Mua'), makeUser('Hệ Thống', ['SYSTEM'])]) {
        await get('/admin/brands', {}, u).expect(403);
        await post('/admin/brands', u, { name: 'Marshall' }).expect(403);
        await t
          .http()
          .post(`${API}/uploads/catalog-image`)
          .set(auth(u))
          .attach('file', PNG, 'a.png')
          .expect(403);
      }
      const brand = await makeBrand('Marshall');
      expect((await get('/brands').expect(200)).body).toEqual([
        { name: 'Marshall', slug: 'marshall', logoUrl: null },
      ]);
      await patch(`/admin/brands/${brand.id}`, admin, { status: 'HIDDEN' }).expect(200);
      expect((await get('/brands').expect(200)).body).toEqual([]);
    });

    it('tải logo rồi thêm hãng; từ khóa bỏ dấu, luôn có tên hãng; ghi nhật ký', async () => {
      const up = await t
        .http()
        .post(`${API}/uploads/catalog-image`)
        .set(auth(admin))
        .attach('file', PNG, 'a.png')
        .expect(201);
      const res = await post('/admin/brands', admin, {
        name: '  Bang & Olufsen ',
        keywords: ['B&O', 'Beoplay', 'beoplay', ' '],
        logoUrl: up.body.url,
        sort: 5,
      }).expect(201);
      expect(res.body).toMatchObject({
        name: 'Bang & Olufsen',
        slug: 'bang-olufsen',
        keywords: ['bang olufsen', 'b o', 'beoplay'],
        logoUrl: up.body.url,
        sort: 5,
        status: 'ACTIVE',
        productCount: 0,
        proposedBy: null,
      });
      expect(await audits('CREATE_BRAND')).toHaveLength(1);

      // Ảnh trang khác và ảnh banner không dùng được
      for (const logoUrl of [
        'https://evil.example/a.png',
        'http://localhost:9000/san-public/banners/a.webp',
      ]) {
        await post('/admin/brands', admin, { name: 'Khác', logoUrl }).expect(400);
      }
    });

    it('trùng tên (kể cả khác hoa thường, dấu) → BRAND_EXISTS; tên không có chữ → lỗi', async () => {
      await makeBrand('Điện Quang');
      const dup = await post('/admin/brands', admin, { name: 'dien  quang' });
      expect([dup.status, dup.body.code]).toEqual([409, 'BRAND_EXISTS']);
      await post('/admin/brands', admin, { name: '***' }).expect(400);
      const b = await makeBrand('Marshall');
      const rename = await patch(`/admin/brands/${b.id}`, admin, { name: 'Điện quang' });
      expect([rename.status, rename.body.code]).toEqual([409, 'BRAND_EXISTS']);
    });

    it('sửa: chỉ ghi nhật ký khi có đổi; xóa chỉ khi chưa có sản phẩm', async () => {
      const b = await makeBrand('Marshall', { logoUrl: LOGO });
      await patch(`/admin/brands/${b.id}`, admin, { name: 'Marshall' }).expect(200);
      expect(await audits('UPDATE_BRAND')).toHaveLength(0);
      const res = await patch(`/admin/brands/${b.id}`, admin, {
        name: 'Marshall Audio',
        logoUrl: null,
      }).expect(200);
      expect(res.body).toMatchObject({
        slug: 'marshall-audio',
        logoUrl: null,
        keywords: ['marshall audio', 'marshall'],
      });
      expect(await audits('UPDATE_BRAND')).toHaveLength(1);

      const p = await createProduct(
        t,
        seller,
        simpleBody(seller.id, cat('loa'), { brandId: b.id }),
      );
      const list = await get('/admin/brands', { q: 'marshall' }, admin).expect(200);
      expect(list.body.items[0]).toMatchObject({ id: b.id, productCount: 1 });
      const inUse = await t.http().delete(`${API}/admin/brands/${b.id}`).set(auth(admin));
      expect([inUse.status, inUse.body.code]).toEqual([409, 'BRAND_IN_USE']);
      await t.prisma.product.update({ where: { id: p.id }, data: { brandId: null } });
      await t.http().delete(`${API}/admin/brands/${b.id}`).set(auth(admin)).expect(204);
      await t.http().delete(`${API}/admin/brands/${b.id}`).set(auth(admin)).expect(404);
      expect(await audits('DELETE_BRAND')).toHaveLength(1);
    });
  });

  describe('shop đề xuất thương hiệu', () => {
    const propose = (name: string, u = seller) => post('/shops/me/brands', u, { name });
    const productBrand = async (id: string) =>
      (await get(`/products/${id}`).expect(200)).body.brand as { name: string } | null;

    it('dùng được ngay cho hàng của mình, chưa hiện ra sàn; duyệt xong mới hiện, báo cho shop', async () => {
      const res = await propose('Keychron').expect(201);
      expect(res.body).toMatchObject({ name: 'Keychron', slug: 'keychron', status: 'PENDING' });
      // Gửi lại cùng tên: trả lại đề xuất cũ
      expect((await propose('keychron').expect(201)).body.id).toBe(res.body.id);

      const mine = (await get('/shops/me/brands', {}, seller).expect(200)).body;
      expect(mine).toEqual([expect.objectContaining({ id: res.body.id, status: 'PENDING' })]);
      expect((await get('/shops/me/brands', {}, other).expect(200)).body).toEqual([]);
      expect((await get('/brands').expect(200)).body).toEqual([]);

      const p = await createProduct(
        t,
        seller,
        simpleBody(seller.id, cat('chuot-ban-phim'), { brandId: res.body.id }),
      );
      expect(await productBrand(p.id)).toBeNull();
      const filters = { categoryId: cat('chuot-ban-phim') };
      expect((await get('/products/filters', filters).expect(200)).body.brands).toEqual([]);
      expect((await get('/products', { ...filters, brand: 'keychron' })).body.total).toBe(0);

      const ok = await post(`/admin/brands/${res.body.id}/decision`, admin, {
        decision: 'APPROVE',
      }).expect(200);
      expect(ok.body).toMatchObject({
        status: 'ACTIVE',
        proposedBy: { shopName: 'Shop Táo Xanh' },
      });
      expect(await productBrand(p.id)).toMatchObject({ name: 'Keychron', slug: 'keychron' });
      expect((await get('/products', { ...filters, brand: 'keychron' })).body.total).toBe(1);
      expect(await audits('APPROVE_BRAND')).toHaveLength(1);
      expect(await t.prisma.notification.findMany({ where: { userId: seller.id } })).toEqual([
        expect.objectContaining({ type: 'BRAND_APPROVED' }),
      ]);

      // Đã quyết định thì không quyết định lại
      const again = await post(`/admin/brands/${res.body.id}/decision`, admin, {
        decision: 'REJECT',
        reason: 'x',
      });
      expect([again.status, again.body.code]).toEqual([409, 'BRAND_DECIDED']);
    });

    it('từ chối phải có lý do; gỡ hãng khỏi sản phẩm, báo lý do cho shop', async () => {
      const brand = (await propose('Hàng Nhái').expect(201)).body;
      const p = await createProduct(
        t,
        seller,
        simpleBody(seller.id, cat('loa'), { brandId: brand.id }),
      );
      const path = `/admin/brands/${brand.id}/decision`;
      const noReason = await post(path, admin, { decision: 'REJECT' });
      expect(noReason.body.details.fields).toHaveProperty('reason');
      await patch(`/admin/brands/${brand.id}`, admin, { status: 'ACTIVE' }).expect(409);

      await post(path, admin, { decision: 'REJECT', reason: 'Không phải thương hiệu' }).expect(200);
      expect(
        (await t.prisma.product.findUniqueOrThrow({ where: { id: p.id } })).brandId,
      ).toBeNull();
      const [note] = await t.prisma.notification.findMany({ where: { userId: seller.id } });
      expect(note).toMatchObject({ type: 'BRAND_REJECTED' });
      expect(note!.content).toContain('Không phải thương hiệu');

      // Đề xuất lại hãng đã bị từ chối
      const retry = await propose('hang nhai');
      expect([retry.status, retry.body.code]).toEqual([409, 'BRAND_HIDDEN']);
      expect(
        (await get('/admin/brands', { status: 'HIDDEN' }, admin).expect(200)).body.items[0],
      ).toMatchObject({ rejectReason: 'Không phải thương hiệu' });
      // Admin bật lại thì bỏ lý do cũ
      const on = await patch(`/admin/brands/${brand.id}`, admin, { status: 'ACTIVE' }).expect(200);
      expect(on.body.rejectReason).toBeNull();
    });

    it('hãng đã có, hoặc shop khác đang đề xuất thì báo rõ; người chưa có shop không đề xuất được', async () => {
      await makeBrand('Marshall');
      expect((await propose('MARSHALL')).body.code).toBe('BRAND_EXISTS');
      await propose('Keychron').expect(201);
      expect((await propose('Keychron', other)).body.code).toBe('BRAND_PENDING');
      expect((await propose('Mới', makeUser('Người Mua'))).body.code).toBe('SHOP_NOT_ACTIVE');
    });

    it('không gắn được hãng của đề xuất shop khác, hãng đã ẩn, hãng không có', async () => {
      const pending = (await propose('Keychron').expect(201)).body.id as string;
      const hidden = await makeBrand('Cũ Kỹ');
      await patch(`/admin/brands/${hidden.id}`, admin, { status: 'HIDDEN' }).expect(200);
      for (const brandId of [pending, hidden.id, '7b0e3a52-0000-4000-8000-000000000000']) {
        const res = await post('/shops/me/products', other, {
          ...simpleBody(other.id, cat('loa')),
          brandId,
        });
        expect([res.status, res.body.code]).toEqual([400, 'INVALID_BRAND']);
      }
      // Hãng bị ẩn sau khi đã gắn: sửa sản phẩm vẫn lưu được
      const b = await makeBrand('Marshall');
      const body = simpleBody(seller.id, cat('loa'), { brandId: b.id });
      const p = await createProduct(t, seller, body);
      await patch(`/admin/brands/${b.id}`, admin, { status: 'HIDDEN' }).expect(200);
      const put = await t
        .http()
        .put(`${API}/shops/me/products/${p.id}`)
        .set(auth(seller))
        .send({ ...body, variants: [{ id: p.variants[0]!.id, price: 100000 }] });
      expect(put.status).toBe(200);
      expect(put.body.brand).toMatchObject({ name: 'Marshall', status: 'HIDDEN' });
      expect(await productBrand(p.id)).toBeNull();
    });
  });

  describe('mẫu thông số theo danh mục', () => {
    const template = async (slug: string) =>
      (await get(`/categories/${cat(slug)}/specs`).expect(200)).body as Array<{
        key: string;
        label: string;
      }>;

    it('danh mục con theo cha, đặt riêng thì dùng của mình; ghi nhật ký', async () => {
      expect((await template('iphone')).map((f) => f.key)).toContain('ram');
      const res = await patch(`/admin/categories/${cat('iphone')}`, admin, {
        specTemplate: [
          { label: 'Đời chip', options: ['A19', 'A20'], filterable: true },
          { key: 'ram', label: 'RAM' },
        ],
        priceRanges: [{ min: 20_000_000 }, { max: 20_000_000 }],
        imageUrl: 'http://localhost:9000/san-public/catalog/iphone.webp',
      }).expect(200);
      expect(res.body.priceRanges).toEqual([{ max: 20_000_000 }, { min: 20_000_000 }]);
      expect(await template('iphone')).toEqual([
        { key: 'doi_chip', label: 'Đời chip', options: ['A19', 'A20'], filterable: true },
        { key: 'ram', label: 'RAM', filterable: false },
      ]);
      expect((await template('samsung')).map((f) => f.key)).toContain('storage');
      const [log] = await audits('UPDATE_CATEGORY');
      expect(Object.keys(log!.after as object).sort()).toEqual([
        'imageUrl',
        'priceRanges',
        'specTemplate',
      ]);
      // Xóa mẫu riêng: lại theo danh mục cha
      await patch(`/admin/categories/${cat('iphone')}`, admin, { specTemplate: [] }).expect(200);
      expect((await template('iphone')).map((f) => f.key)).toContain('storage');
      await get('/categories/7b0e3a52-0000-4000-8000-000000000000/specs').expect(404);
    });

    it('báo lỗi đúng ô; ảnh phải tải lên từ trang này', async () => {
      const path = `/admin/categories/${cat('iphone')}`;
      const dup = await patch(path, admin, {
        specTemplate: [{ label: 'RAM' }, { label: 'ram' }],
      }).expect(400);
      expect(dup.body.details.fields).toHaveProperty(['specTemplate.1.label']);
      const range = await patch(path, admin, { priceRanges: [{ min: 5, max: 5 }] }).expect(400);
      expect(range.body.details.fields).toHaveProperty(['priceRanges.0']);
      for (const body of [
        { imageUrl: 'https://evil.example/a.png' },
        { specTemplate: [{ label: '' }] },
        { specTemplate: [{ key: 'SAI MÃ', label: 'A' }] },
        { priceRanges: Array.from({ length: 7 }, (_, i) => ({ min: i + 1 })) },
      ]) {
        await patch(path, admin, body).expect(400);
      }
    });

    it('seller nhập thông số: theo mẫu đứng trước, dòng riêng ở sau; sai báo đúng ô', async () => {
      const body = simpleBody(seller.id, cat('iphone'), {
        specs: [
          { label: 'Màu viền', value: 'Titan' },
          { key: 'ram', label: '', value: '12 GB' },
          { key: 'cpu', label: '', value: '' },
        ],
      });
      const res = await post('/shops/me/products', seller, body).expect(201);
      expect(res.body.specs).toEqual([
        { key: 'ram', label: 'RAM', value: '12 GB' },
        { label: 'Màu viền', value: 'Titan' },
      ]);
      expect((await get(`/products/${res.body.id}`).expect(200)).body.specs).toEqual([
        { label: 'RAM', value: '12 GB' },
        { label: 'Màu viền', value: 'Titan' },
      ]);

      // Không gửi specs/brandId khi sửa: giữ nguyên
      const put = await t
        .http()
        .put(`${API}/shops/me/products/${res.body.id}`)
        .set(auth(seller))
        .send({
          ...simpleBody(seller.id, cat('iphone')),
          variants: [{ id: res.body.variants[0].id, price: 100000 }],
        })
        .expect(200);
      expect(put.body.specs).toHaveLength(2);

      // Admin đổi nhãn: hàng cũ hiện nhãn mới
      await patch(`/admin/categories/${cat('dien-thoai')}`, admin, {
        specTemplate: [{ key: 'ram', label: 'Bộ nhớ RAM', options: ['8 GB'] }],
      }).expect(200);
      expect((await get(`/products/${res.body.id}`).expect(200)).body.specs[0]).toEqual({
        label: 'Bộ nhớ RAM',
        value: '12 GB',
      });
      const bad = await post('/shops/me/products', seller, body).expect(400);
      expect(bad.body.details.fields).toHaveProperty(['specs.1.value']);
      await post('/shops/me/products', seller, {
        ...body,
        specs: Array.from({ length: 41 }, (_, i) => ({ label: `A${i}`, value: 'b' })),
      }).expect(400);
    });
  });

  describe('lọc theo hãng và thông số', () => {
    let apple: { id: string };
    let samsung: { id: string };
    const ids: Record<string, string> = {};

    beforeEach(async () => {
      apple = await makeBrand('Apple', { keywords: ['iphone'] });
      samsung = await makeBrand('Samsung', { keywords: ['galaxy'] });
      const add = async (
        key: string,
        slug: string,
        brandId: string,
        ram: string,
        price: number,
      ) => {
        ids[key] = (
          await createProduct(
            t,
            seller,
            simpleBody(seller.id, cat(slug), {
              name: `Máy ${key} đời mới`,
              brandId,
              specs: [{ key: 'ram', label: '', value: ram }],
              variants: [{ price, stock: 5 }],
            }),
          )
        ).id;
      };
      await add('a8', 'iphone', apple.id, '8 GB', 20_000_000);
      await add('a12', 'iphone', apple.id, '12 GB', 30_000_000);
      await add('s12', 'samsung', samsung.id, '12 GB', 15_000_000);
    });

    const found = async (query: object) =>
      (
        (await get('/products', { categoryId: cat('dien-thoai'), ...query }).expect(200)).body
          .items as Array<{ id: string }>
      )
        .map((i) => Object.keys(ids).find((k) => ids[k] === i.id))
        .sort();

    it('lọc trang danh mục theo hãng, một hoặc nhiều giá trị, kết hợp với giá', async () => {
      expect(await found({ brand: 'apple' })).toEqual(['a12', 'a8']);
      expect(await found(pick({ ram: ['12 GB'] }))).toEqual(['a12', 's12']);
      expect(await found(pick({ ram: ['12 GB', '8 GB'] }))).toEqual(['a12', 'a8', 's12']);
      expect(await found({ ...pick({ ram: ['12 GB'] }), brand: 'apple' })).toEqual(['a12']);
      expect(await found({ ...pick({ ram: ['12 GB'] }), maxPrice: 20_000_000 })).toEqual(['s12']);
      expect(await found(pick({ ram: ['64 GB'] }))).toEqual([]);
      expect(await found({ brand: 'khong-co' })).toEqual([]);
      // Nhiều hãng cách nhau bởi dấu phẩy: hàng của hãng nào trong số đã chọn cũng ra (Test 3, DM-01)
      expect(await found({ brand: 'apple,samsung' })).toEqual(['a12', 'a8', 's12']);
      expect(await found({ ...pick({ ram: ['12 GB'] }), brand: 'apple,samsung' })).toEqual([
        'a12',
        's12',
      ]);
      expect(await found({ brand: 'samsung,khong-co' })).toEqual(['s12']);
      // Ký tự lạ chỉ là chữ, không thành câu lệnh
      expect(await found(pick({ ram: [`8 GB"}]'; DROP TABLE brands; --`] }))).toEqual([]);
      expect(await t.prisma.brand.count()).toBe(2);
    });

    it('có từ khóa: tìm được theo hãng dù tên không có tên hãng, lọc được theo thông số', async () => {
      expect(await found({ q: 'apple' })).toEqual(['a12', 'a8']);
      expect(await found({ q: 'apple', ...pick({ ram: ['8 GB'] }) })).toEqual(['a8']);
      const res = await get('/products', { q: 'may doi moi' }).expect(200);
      expect(res.body.search.facets.brands).toEqual([
        { value: 'apple', label: 'Apple', count: 2 },
        { value: 'samsung', label: 'Samsung', count: 1 },
      ]);
      expect(await found({ q: 'may doi moi', brand: 'apple,samsung' })).toEqual([
        'a12',
        'a8',
        's12',
      ]);
      expect(await found({ q: 'may doi moi', brand: 'samsung' })).toEqual(['s12']);
      // Hãng bị ẩn: mất khỏi bộ lọc, hàng vẫn bán
      await patch(`/admin/brands/${samsung.id}`, admin, { status: 'HIDDEN' }).expect(200);
      const after = await get('/products', { q: 'may doi moi' }).expect(200);
      expect(after.body.total).toBe(3);
      expect(after.body.search.facets.brands).toHaveLength(1);
      expect(await found({ brand: 'samsung' })).toEqual([]);
    });

    it('GET /products/filters đếm theo lựa chọn còn lại', async () => {
      const filters = async (query: object = {}) =>
        (await get('/products/filters', { categoryId: cat('dien-thoai'), ...query }).expect(200))
          .body;
      expect(await filters()).toEqual({
        brands: [
          { value: 'apple', label: 'Apple', count: 2 },
          { value: 'samsung', label: 'Samsung', count: 1 },
        ],
        specs: [
          {
            key: 'ram',
            label: 'RAM',
            values: [
              { value: '8 GB', label: '8 GB', count: 1 },
              { value: '12 GB', label: '12 GB', count: 2 },
            ],
          },
        ],
      });
      // Chọn cả hai hãng: RAM đếm trên hàng của cả hai
      const both = await filters({ brand: 'apple,samsung' });
      expect(both.specs[0].values.map((v: { count: number }) => v.count)).toEqual([1, 2]);
      const picked = await filters({ brand: 'samsung', maxPrice: 20_000_000 });
      expect(picked.brands.map((b: { count: number }) => b.count)).toEqual([1, 1]);
      expect(picked.specs).toEqual([]);
      const withSpec = await filters({ brand: 'samsung', ...pick({ ram: ['8 GB'] }) });
      expect(withSpec.specs[0].values).toEqual([
        { value: '8 GB', label: '8 GB', count: 0 },
        { value: '12 GB', label: '12 GB', count: 1 },
      ]);
      // Hàng ẩn không được đếm
      await t.prisma.product.update({ where: { id: ids.s12 }, data: { status: 'HIDDEN' } });
      expect((await filters()).brands).toHaveLength(1);
    });

    it('tham số sai báo 400', async () => {
      await get('/products/filters').expect(400);
      await get('/products/filters', {
        categoryId: '7b0e3a52-0000-4000-8000-000000000000',
      }).expect(404);
      for (const specs of ['x', '[]', '{"ram":"8 GB"}', '{"RAM X":["8"]}']) {
        await get('/products', { specs }).expect(400);
        await get('/products/filters', { categoryId: cat('iphone'), specs }).expect(400);
      }
    });
  });

  describe('chuyển dữ liệu một lần', () => {
    const run = () => t.app.get(CatalogSetup).run();

    it('tạo hãng, đặt mẫu, chép thông số từ mô tả, gắn hãng theo tên; chạy lại không làm gì', async () => {
      // Như database trước khi có tính năng: danh mục trống mẫu, sản phẩm chỉ có mô tả
      await t.prisma.category.updateMany({
        data: { specTemplate: [], priceRanges: [], imageUrl: null },
      });
      const description =
        'Máy chính hãng, nguyên hộp.\n\nThông số nổi bật:\n- RAM: 12 GB\n- Chất liệu: Titan\n\nBảo hành: 12 tháng';
      const old = await createProduct(
        t,
        seller,
        simpleBody(seller.id, cat('iphone'), { name: 'Điện thoại iPhone 17 Pro', description }),
      );
      const edited = await createProduct(
        t,
        seller,
        simpleBody(seller.id, cat('iphone'), {
          name: 'iPhone 16 đã nhập tay',
          description,
          specs: [{ label: 'RAM', value: '16 GB' }],
        }),
      );
      const plain = await createProduct(t, seller, simpleBody(seller.id, cat('op-lung')));
      // Admin đã tự đặt mẫu cho một danh mục
      const own = [{ key: 'x', label: 'Riêng', filterable: false }];
      await t.prisma.category.update({
        where: { id: cat('laptop') },
        data: { specTemplate: own },
      });
      const before = await t.prisma.product.findUniqueOrThrow({ where: { id: old.id } });

      expect(await run()).toEqual({ categories: expect.any(Number), specs: 1, brands: 2 });

      const brands = await t.prisma.brand.findMany({ orderBy: { sort: 'asc' } });
      expect(brands).toHaveLength(12);
      expect(brands[0]).toMatchObject({ name: 'NOMAD', status: 'ACTIVE' });
      const after = await t.prisma.product.findUniqueOrThrow({
        where: { id: old.id },
        include: { brand: true },
      });
      expect(after.brand?.slug).toBe('apple');
      expect(after.specs).toEqual([
        { key: 'ram', label: 'RAM', value: '12 GB' },
        { label: 'Chất liệu', value: 'Titan' },
      ]);
      // Không sửa mô tả, không đổi ngày sửa
      expect(after.description).toBe(before.description);
      expect(after.updatedAt).toEqual(before.updatedAt);
      // Thứ người dùng đã nhập giữ nguyên
      const kept = await t.prisma.product.findUniqueOrThrow({ where: { id: edited.id } });
      expect(kept.specs).toEqual([{ label: 'RAM', value: '16 GB' }]);
      const none = await t.prisma.product.findUniqueOrThrow({ where: { id: plain.id } });
      expect([none.brandId, none.specs]).toEqual([null, []]);
      const laptop = await t.prisma.category.findUniqueOrThrow({ where: { id: cat('laptop') } });
      expect(laptop.specTemplate).toEqual(own);
      expect(laptop.imageUrl).toBe('/home/macbook-air-m5.webp');

      // Admin xóa hãng, gỡ hãng của sản phẩm: khởi động lại không tạo lại
      await t.prisma.product.update({ where: { id: old.id }, data: { brandId: null, specs: [] } });
      await t.prisma.brand.delete({ where: { slug: 'nomad' } });
      expect(await run()).toBeNull();
      expect(await t.prisma.brand.count()).toBe(11);
      const last = await t.prisma.product.findUniqueOrThrow({ where: { id: old.id } });
      expect([last.brandId, last.specs]).toEqual([null, []]);
    });

    it('hai bản service cùng khởi động: chỉ một bản làm', async () => {
      const results = await Promise.all([run(), run()]);
      expect(results.filter((r) => r !== null)).toHaveLength(1);
      expect(await t.prisma.brand.count()).toBe(12);
    });

    it('hãng admin đã sửa không bị ghi đè khi nạp hãng mặc định', async () => {
      await ensureDefaultBrands(t.prisma);
      await t.prisma.brand.update({ where: { slug: 'apple' }, data: { name: 'Apple Inc.' } });
      await ensureDefaultBrands(t.prisma);
      expect((await t.prisma.brand.findUniqueOrThrow({ where: { slug: 'apple' } })).name).toBe(
        'Apple Inc.',
      );
    });
  });
});
