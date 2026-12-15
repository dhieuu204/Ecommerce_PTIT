import { CatalogSetup } from '../src/catalog/catalog-setup.service';
import {
  createProduct,
  createShop,
  img,
  loadCategories,
  phoneBody,
  simpleBody,
  type TestUser,
} from './catalog-fixtures';
import {
  API,
  createTestApp,
  describeDb,
  loadSampleLocations,
  makeUser,
  resetDb,
  type TestApp,
} from './helpers';

describeDb('Xem hàng công khai (CAT-04, SRC-01)', () => {
  let t: TestApp;
  let cat: (slug: string) => string;
  let sellerA: TestUser;
  let sellerB: TestUser;
  let shopA: { id: string; name: string | null };
  let shopB: { id: string; name: string | null };
  /** Sản phẩm theo tên ngắn */
  const p: Record<string, Awaited<ReturnType<typeof createProduct>>> = {};

  const search = (query: object = {}) => t.http().get(`${API}/products`).query(query).expect(200);
  const ids = async (query: object = {}) =>
    (await search(query)).body.items.map((c: { id: string }) => c.id);

  beforeAll(async () => {
    t = await createTestApp();
    await loadSampleLocations(t);
    await resetDb(t.prisma);
    cat = await loadCategories(t);
    sellerA = makeUser('Nguyễn Văn An');
    sellerB = makeUser('Trần Thị Bình');
    shopA = await createShop(t, sellerA, 'ACTIVE', 'Shop Táo Xanh');
    shopB = await createShop(t, sellerB, 'ACTIVE', 'Shop Điện Máy');
    const suspended = makeUser('Lê Văn Cường');
    await createShop(t, suspended, 'SUSPENDED', 'Shop Bị Đình Chỉ');

    p.iphone = await createProduct(
      t,
      sellerA,
      phoneBody(sellerA.id, cat('iphone'), { name: 'Điện thoại iPhone 16 Pro Max' }),
    );
    p.case = await createProduct(
      t,
      sellerA,
      simpleBody(sellerA.id, cat('op-lung'), { name: 'Ốp lưng iPhone 16 trong suốt' }),
    );
    p.samsung = await createProduct(
      t,
      sellerB,
      simpleBody(sellerB.id, cat('samsung'), {
        name: 'Điện thoại Samsung Galaxy S24',
        variants: [{ price: 18000000, originalPrice: 20000000, stock: 3 }],
      }),
    );
    p.headphone = await createProduct(
      t,
      sellerB,
      simpleBody(sellerB.id, cat('tai-nghe'), {
        name: 'Tai nghe không dây chống ồn',
        variants: [{ price: 2500000, stock: 2 }],
      }),
    );
    p.hidden = await createProduct(
      t,
      sellerB,
      simpleBody(sellerB.id, cat('iphone'), { name: 'Điện thoại iPhone cũ đã ẩn' }),
    );
    await t.prisma.product.update({ where: { id: p.hidden.id }, data: { status: 'HIDDEN' } });
    p.suspended = await createProduct(
      t,
      suspended,
      simpleBody(suspended.id, cat('iphone'), { name: 'Điện thoại iPhone của shop bị đình chỉ' }),
    );
    // Thời gian tạo cách nhau 1 phút theo thứ tự trên (không phụ thuộc tốc độ máy)
    for (const [i, key] of [
      'iphone',
      'case',
      'samsung',
      'headphone',
      'hidden',
      'suspended',
    ].entries()) {
      await t.prisma.product.update({
        where: { id: p[key]!.id },
        data: { createdAt: new Date(Date.UTC(2026, 9, 1, 0, i)) },
      });
    }
    // Tai nghe hết hàng (còn 2 nhưng đang giữ 2), bán chạy nhất
    await t.prisma.productVariant.updateMany({
      where: { productId: p.headphone.id },
      data: { reserved: 2 },
    });
    await t.prisma.product.update({ where: { id: p.headphone.id }, data: { soldCount: 50 } });
    await t.prisma.product.update({ where: { id: p.samsung.id }, data: { soldCount: 10 } });
  });
  afterAll(() => t.app.close());

  describe('GET /products', () => {
    it('không cần đăng nhập; chỉ hàng đang bán, mới nhất trước', async () => {
      const res = await search();
      expect(res.body.total).toBe(4);
      expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([
        p.headphone!.id,
        p.samsung!.id,
        p.case!.id,
        p.iphone!.id,
      ]);
    });

    it('thẻ sản phẩm: ảnh, khoảng giá, giá gốc của biến thể rẻ nhất, lựa chọn nhóm 1, còn hàng, shop', async () => {
      const items = (await search()).body.items as Array<{ id: string }>;
      expect(items.find((c) => c.id === p.iphone!.id)).toEqual({
        id: p.iphone!.id,
        name: 'Điện thoại iPhone 16 Pro Max',
        image: img(sellerA.id, 'cover'),
        minPrice: 25000000,
        maxPrice: 28000000,
        originalPrice: 28000000,
        option1Name: 'Màu sắc',
        option1Values: ['Đen', 'Trắng'],
        soldCount: 0,
        inStock: true,
        shop: {
          id: shopA.id,
          name: 'Shop Táo Xanh',
          logoUrl: `http://localhost:9000/san-public/shop-logos/${sellerA.id}/logo.png`,
          location: 'Hà Nội',
          official: false,
        },
        createdAt: expect.any(String),
        ratingAvg: null,
        ratingCount: 0,
        // Không có Flash Sale đang chạy (FLS-03)
        flash: null,
      });
      expect(items.find((c) => c.id === p.case!.id)).toMatchObject({
        originalPrice: null,
        option1Name: null,
        option1Values: [],
      });
      expect(items.find((c) => c.id === p.headphone!.id)).toMatchObject({ inStock: false });
    });

    it('sản phẩm chỉ có ảnh theo màu: thẻ lấy ảnh đầu tiên làm ảnh đại diện', async () => {
      const common = await t.prisma.productImage.findMany({
        where: { productId: p.iphone!.id, option1Value: null },
        select: { id: true },
      });
      const ids = common.map((c) => c.id);
      await t.prisma.productImage.updateMany({
        where: { id: { in: ids } },
        data: { option1Value: 'Đen' },
      });
      const items = (await search()).body.items as Array<{ id: string; image: string | null }>;
      const first = await t.prisma.productImage.findFirstOrThrow({
        where: { productId: p.iphone!.id },
        orderBy: { sort: 'asc' },
      });
      expect(items.find((c) => c.id === p.iphone!.id)?.image).toBe(first.url);
      await t.prisma.productImage.updateMany({
        where: { id: { in: ids } },
        data: { option1Value: null },
      });
    });

    it('tìm không phân biệt dấu, hoa thường, khớp đầu từ', async () => {
      const phones = [p.samsung!.id, p.iphone!.id];
      expect(await ids({ q: 'dien thoai', sort: 'newest' })).toEqual(phones);
      expect(await ids({ q: 'Điện Thoại', sort: 'newest' })).toEqual(phones);
      expect(await ids({ q: 'ĐIỆN THOẠI', sort: 'newest' })).toEqual(phones);
      expect(await ids({ q: 'ip', sort: 'newest' })).toEqual([p.case!.id, p.iphone!.id]);
      expect(await ids({ q: 'dien thoai ip' })).toEqual([p.iphone!.id]);
      expect(await ids({ q: 'khong day' })).toEqual([p.headphone!.id]);
      expect(await ids({ q: 'xyz' })).toEqual([]);
      expect(await ids({ q: 'thoai dien' })).toHaveLength(2);
      // Ký tự đặc biệt không làm lỗi truy vấn
      expect((await search({ q: "ip' & | !:*()" })).body.total).toBe(2);
      expect((await search({ q: '&&&' })).body.total).toBe(4);
    });

    it('có q thì mặc định xếp theo độ liên quan', async () => {
      // "iphone 16" khớp cả hai; tên ngắn hơn khớp nhiều hơn nên lên trước
      const res = await ids({ q: 'iphone' });
      expect(res).toHaveLength(2);
      expect(res).toEqual(await ids({ q: 'iphone', sort: 'relevance' }));
    });

    it('lọc danh mục (cấp 1 gồm con), giá thấp nhất, shop', async () => {
      expect(await ids({ categoryId: cat('dien-thoai') })).toEqual([p.samsung!.id, p.iphone!.id]);
      expect(await ids({ categoryId: cat('iphone') })).toEqual([p.iphone!.id]);
      expect(await ids({ categoryId: cat('phu-kien') })).toEqual([p.case!.id]);
      expect(await ids({ minPrice: 2500000, maxPrice: 20000000 })).toEqual([
        p.headphone!.id,
        p.samsung!.id,
      ]);
      expect(await ids({ shopId: shopA.id })).toEqual([p.case!.id, p.iphone!.id]);
      expect(await ids({ shopId: shopB.id, q: 'tai nghe' })).toEqual([p.headphone!.id]);
    });

    it('sắp xếp giá tăng, giá giảm, bán chạy', async () => {
      expect(await ids({ sort: 'price_asc' })).toEqual([
        p.case!.id,
        p.headphone!.id,
        p.samsung!.id,
        p.iphone!.id,
      ]);
      expect(await ids({ sort: 'price_desc' })).toEqual([
        p.iphone!.id,
        p.samsung!.id,
        p.headphone!.id,
        p.case!.id,
      ]);
      expect((await ids({ sort: 'best_selling' })).slice(0, 2)).toEqual([
        p.headphone!.id,
        p.samsung!.id,
      ]);
    });

    it('phân trang; tham số sai → VALIDATION_ERROR', async () => {
      const page2 = await search({ pageSize: 3, page: 2 });
      expect(page2.body).toMatchObject({ total: 4, page: 2, pageSize: 3 });
      expect(page2.body.items.map((c: { id: string }) => c.id)).toEqual([p.iphone!.id]);
      const empty = await search({ page: 9 });
      expect(empty.body).toMatchObject({ total: 4, items: [] });

      // BM-06: số vượt cột số nguyên của database → 400, không phải 500
      for (const query of [
        { sort: 'cheap' },
        { categoryId: 'abc' },
        { minPrice: -1 },
        { maxPrice: '999999999999999999999' },
        { minPrice: '2147483648' },
        { page: '1e21' },
      ]) {
        const res = await t.http().get(`${API}/products`).query(query).expect(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
    });

    it('shop bị đình chỉ rồi khôi phục: hàng biến mất rồi hiện lại', async () => {
      await t.prisma.shop.update({ where: { id: shopB.id }, data: { status: 'SUSPENDED' } });
      expect(await ids()).toEqual([p.case!.id, p.iphone!.id]);
      await t.prisma.shop.update({ where: { id: shopB.id }, data: { status: 'ACTIVE' } });
      expect(await ids()).toHaveLength(4);
    });
  });

  describe('GET /products/{productId}', () => {
    it('chi tiết hàng đang bán, không lộ tồn và lượng đang giữ', async () => {
      // Một biến thể đã bỏ không hiện
      await t.prisma.productVariant.updateMany({
        where: { productId: p.iphone!.id, option1Value: 'Trắng' },
        data: { active: false },
      });
      await t.prisma.productVariant.updateMany({
        where: { productId: p.iphone!.id, option2Value: '256GB' },
        data: { reserved: 2 },
      });
      const res = await t.http().get(`${API}/products/${p.iphone!.id}`).expect(200);
      expect(res.body).toEqual({
        commissionRate: null,
        flashSale: null,
        brand: null,
        specs: [],
        id: p.iphone!.id,
        name: 'Điện thoại iPhone 16 Pro Max',
        description: 'Hàng chính hãng VN/A, nguyên seal, bảo hành 12 tháng.',
        status: 'ACTIVE',
        weight: 400,
        soldCount: 0,
        createdAt: '2026-10-01T00:00:00.000Z',
        minPrice: 25000000,
        maxPrice: 28000000,
        option1Name: 'Màu sắc',
        option2Name: 'Dung lượng',
        category: {
          id: cat('iphone'),
          name: 'iPhone',
          slug: 'iphone',
          parent: { id: cat('dien-thoai'), name: 'Điện thoại', slug: 'dien-thoai' },
        },
        images: [
          { url: img(sellerA.id, 'cover'), option1Value: null },
          { url: img(sellerA.id, 'side'), option1Value: null },
          { url: img(sellerA.id, 'black'), option1Value: 'Đen' },
        ],
        variants: [
          {
            id: expect.any(String),
            option1Value: 'Đen',
            option2Value: '128GB',
            price: 25000000,
            originalPrice: 28000000,
            available: 10,
          },
          {
            id: expect.any(String),
            option1Value: 'Đen',
            option2Value: '256GB',
            price: 28000000,
            originalPrice: null,
            available: 3,
          },
        ],
        shop: {
          id: shopA.id,
          name: 'Shop Táo Xanh',
          logoUrl: `http://localhost:9000/san-public/shop-logos/${sellerA.id}/logo.png`,
          productCount: 2,
          joinedAt: expect.any(String),
          official: false,
          vacation: null,
          freeShip: null,
        },
        ratingAvg: null,
        ratingCount: 0,
        likeCount: 0,
        liked: false,
      });
      await t.prisma.productVariant.updateMany({
        where: { productId: p.iphone!.id },
        data: { active: true, reserved: 0 },
      });
    });

    it('sản phẩm ẩn, shop bị đình chỉ, không có hoặc mã sai → 404', async () => {
      for (const id of [
        p.hidden!.id,
        p.suspended!.id,
        '00000000-0000-4000-8000-000000000000',
        'khong-phai-uuid',
      ]) {
        const res = await t.http().get(`${API}/products/${id}`).expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
    });
  });

  describe('GET /shops/{shopId}', () => {
    it('trang shop đang hoạt động; ngày tham gia là lúc hồ sơ được duyệt', async () => {
      const approvedAt = new Date('2026-09-01T03:00:00Z');
      await t.prisma.shopApplication.create({
        data: {
          shopId: shopA.id,
          version: 1,
          type: 'REGISTER',
          status: 'APPROVED',
          data: {},
          requestKey: `key-${shopA.id}`,
          decidedAt: approvedAt,
        },
      });
      const res = await t.http().get(`${API}/shops/${shopA.id}`).expect(200);
      expect(res.body).toEqual({
        id: shopA.id,
        name: 'Shop Táo Xanh',
        logoUrl: `http://localhost:9000/san-public/shop-logos/${sellerA.id}/logo.png`,
        coverUrl: null,
        description: 'Shop bán đồ công nghệ chính hãng',
        provinceName: 'Hà Nội',
        productCount: 2,
        joinedAt: approvedAt.toISOString(),
        status: 'ACTIVE',
        suspended: false,
        ratingAvg: null,
        ratingCount: 0,
        followerCount: 0,
        following: false,
        official: false,
        vacation: null,
        freeShip: null,
        groups: [],
        // Danh mục shop đang bán (SHP-07): bằng số sản phẩm thì xếp theo tên
        categories: [
          { id: cat('iphone'), name: 'iPhone', slug: 'iphone', productCount: 1 },
          { id: cat('op-lung'), name: 'Ốp lưng', slug: 'op-lung', productCount: 1 },
        ],
      });
    });

    it('shop bị đình chỉ vẫn mở được, ghi tạm ngừng bán, không còn sản phẩm đang bán', async () => {
      const shop = await t.prisma.shop.findFirstOrThrow({ where: { name: 'Shop Bị Đình Chỉ' } });
      const res = await t.http().get(`${API}/shops/${shop.id}`).expect(200);
      expect(res.body).toMatchObject({
        status: 'SUSPENDED',
        suspended: true,
        productCount: 0,
        categories: [],
      });
    });

    it('shop chưa duyệt hoặc mã sai → 404; GET /shops/me vẫn là shop của tôi', async () => {
      const pendingOwner = makeUser();
      const pending = await createShop(t, pendingOwner, 'PENDING');
      await t.http().get(`${API}/shops/${pending.id}`).expect(404);
      await t.http().get(`${API}/shops/khong-phai-uuid`).expect(404);

      await t.http().get(`${API}/shops/me`).expect(401);
      const me = await t
        .http()
        .get(`${API}/shops/me`)
        .set('Authorization', `Bearer ${sellerA.token}`)
        .expect(200);
      expect(me.body).toMatchObject({ status: 'ACTIVE', shop: { id: shopA.id } });
    });
  });

  // Để cuối file: các test này thêm sản phẩm, không làm lệch số đếm của các khối trên
  describe('so giá giữa các shop và danh sách shop', () => {
    let fresh: { id: string };
    let used: { id: string };
    let soldOut: { id: string };

    beforeAll(async () => {
      fresh = await createProduct(
        t,
        sellerB,
        simpleBody(sellerB.id, cat('iphone'), {
          name: '[Chính hãng VN/A] Điện thoại iPhone 16 Pro Max',
          variants: [{ price: 24000000, stock: 4 }],
        }),
      );
      const third = makeUser('Phạm Văn Dũng');
      await createShop(t, third, 'ACTIVE', 'Shop Máy Cũ');
      used = await createProduct(
        t,
        third,
        simpleBody(third.id, cat('iphone'), {
          name: 'Điện thoại iPhone 16 Pro Max cũ đẹp 99%',
          variants: [{ price: 18000000, stock: 1 }],
        }),
      );
      const fourth = makeUser('Vũ Thị Em');
      await createShop(t, fourth, 'ACTIVE', 'Shop Hết Hàng');
      soldOut = await createProduct(
        t,
        fourth,
        simpleBody(fourth.id, cat('iphone'), {
          name: 'iPhone 16 Pro Max chính hãng',
          variants: [{ price: 20000000, stock: 0 }],
        }),
      );
      // Tạo hãng mặc định và gắn hãng theo tên, như lần khởi động đầu tiên
      await t.app.get(CatalogSetup).run();
    });

    it('liệt kê shop cùng bán: hàng mới trước, nhãn giá tốt nhất, bỏ shop hết hàng', async () => {
      const res = await t.http().get(`${API}/products/${p.iphone!.id}/sellers`).expect(200);
      const rows = res.body as Array<{
        id: string;
        current: boolean;
        used: boolean;
        bestPrice: boolean;
        shop: { location: string };
      }>;
      expect(rows.map((r) => r.id)).toEqual([fresh.id, p.iphone!.id, used.id]);
      expect(rows.map((r) => r.current)).toEqual([false, true, false]);
      expect(rows.map((r) => r.bestPrice)).toEqual([true, false, false]);
      expect(rows.map((r) => r.used)).toEqual([false, false, true]);
      expect(rows.some((r) => r.id === soldOut.id)).toBe(false);
      expect(rows[0]!.shop.location).toBe('Hà Nội');
    });

    it('giá so sánh chỉ tính phân loại còn hàng', async () => {
      const where = { productId: p.iphone!.id, price: 25000000 };
      await t.prisma.productVariant.updateMany({ where, data: { stock: 0 } });
      const res = await t.http().get(`${API}/products/${p.iphone!.id}/sellers`).expect(200);
      await t.prisma.productVariant.updateMany({ where, data: { stock: 10 } });
      const current = (res.body as Array<{ current: boolean; minPrice: number }>).find(
        (r) => r.current,
      );
      expect(current!.minPrice).toBe(28000000);
    });

    it('không có shop khác bán thì rỗng; sản phẩm không còn bán → 404', async () => {
      const res = await t.http().get(`${API}/products/${p.samsung!.id}/sellers`).expect(200);
      expect(res.body).toEqual([]);
      await t.http().get(`${API}/products/${p.hidden!.id}/sellers`).expect(404);
    });

    it('GET /shops: chỉ shop đang bán có hàng, kèm số liệu', async () => {
      const res = await t.http().get(`${API}/shops`).query({ pageSize: 50 }).expect(200);
      const names = res.body.items.map((s: { name: string }) => s.name);
      expect(names).toEqual(expect.arrayContaining(['Shop Táo Xanh', 'Shop Điện Máy']));
      expect(names).not.toContain('Shop Bị Đình Chỉ');
      expect(res.body.total).toBe(names.length);
      expect(res.body.items.find((s: { id: string }) => s.id === shopA.id)).toMatchObject({
        name: 'Shop Táo Xanh',
        location: 'Hà Nội',
        productCount: 2,
        matchedCount: 2,
      });
    });

    it('GET /shops?q=: khớp tên shop (không dấu) lên đầu, hoặc có sản phẩm khớp', async () => {
      const byName = await t.http().get(`${API}/shops`).query({ q: 'may cu' }).expect(200);
      expect(byName.body.items[0].name).toBe('Shop Máy Cũ');
      const byProduct = await t.http().get(`${API}/shops`).query({ q: 'galaxy s24' }).expect(200);
      expect(byProduct.body.items.map((s: { id: string }) => s.id)).toEqual([shopB.id]);
      expect(byProduct.body.items[0].matchedCount).toBe(1);
      const none = await t.http().get(`${API}/shops`).query({ q: 'khongcogi' }).expect(200);
      expect(none.body).toMatchObject({ items: [], total: 0 });
    });

    it('nhãn "Chính hãng" hiện ở thẻ sản phẩm, trang shop, danh sách shop; lọc và đếm khi tìm', async () => {
      await t.prisma.shop.update({ where: { id: shopA.id }, data: { official: true } });
      try {
        const card = (await search({ q: 'iphone 16 pro max' })).body;
        const mine = card.items.find((c: { id: string }) => c.id === p.iphone!.id);
        expect(mine.shop.official).toBe(true);
        expect(card.search.facets.official).toBe(
          card.items.filter((c: { shop: { official: boolean } }) => c.shop.official).length,
        );
        const only = (await search({ q: 'iphone 16 pro max', official: true })).body;
        expect(only.items.every((c: { shop: { id: string } }) => c.shop.id === shopA.id)).toBe(
          true,
        );
        expect((await t.http().get(`${API}/shops/${shopA.id}`).expect(200)).body.official).toBe(
          true,
        );
        const shops = (await t.http().get(`${API}/shops`).query({ pageSize: 50 }).expect(200)).body;
        expect(shops.items.find((s: { id: string }) => s.id === shopA.id).official).toBe(true);
        expect(
          (await t.http().get(`${API}/products/${p.iphone!.id}`).expect(200)).body.shop.official,
        ).toBe(true);
      } finally {
        await t.prisma.shop.update({ where: { id: shopA.id }, data: { official: false } });
      }
    });

    it('GET /shops: lọc nơi bán và nhãn, sắp xếp, số đếm, kèm sản phẩm bán chạy', async () => {
      await t.prisma.shop.update({
        where: { id: shopA.id },
        data: { official: true, ratingCount: 2, ratingTotal: 6 },
      });
      await t.prisma.shop.update({
        where: { id: shopB.id },
        data: { ratingCount: 1, ratingTotal: 5 },
      });
      try {
        const all = (
          await t.http().get(`${API}/shops`).query({ pageSize: 50, products: 2 }).expect(200)
        ).body;
        expect(all.facets.official).toBe(1);
        expect(all.facets.locations).toEqual([
          { value: 'Hà Nội', label: 'Hà Nội', count: all.total },
        ]);
        const a = all.items.find((s: { id: string }) => s.id === shopA.id);
        expect(a.topProducts.length).toBeGreaterThan(0);
        expect(a.topProducts.length).toBeLessThanOrEqual(2);
        expect(a.topProducts[0]).toEqual({
          id: expect.any(String),
          name: expect.any(String),
          image: expect.anything(),
          minPrice: expect.any(Number),
        });
        expect(a).toMatchObject({ followerCount: 0, joinedAt: expect.any(String) });
        // Không xin sản phẩm kèm thì mảng rỗng
        const plain = (await t.http().get(`${API}/shops`).expect(200)).body;
        expect(plain.items[0].topProducts).toEqual([]);

        const official = (await t.http().get(`${API}/shops`).query({ official: true }).expect(200))
          .body;
        expect(official.items.map((s: { id: string }) => s.id)).toEqual([shopA.id]);
        expect(official.facets.locations).toEqual([{ value: 'Hà Nội', label: 'Hà Nội', count: 1 }]);

        const hn = (await t.http().get(`${API}/shops`).query({ location: 'Hà Nội' }).expect(200))
          .body;
        expect(hn.total).toBe(all.total);
        const hcm = (await t.http().get(`${API}/shops`).query({ location: 'TP.HCM' }).expect(200))
          .body;
        expect(hcm).toMatchObject({ total: 0, items: [] });

        const rating = (await t.http().get(`${API}/shops`).query({ sort: 'rating' }).expect(200))
          .body;
        expect(rating.items.slice(0, 2).map((s: { id: string }) => s.id)).toEqual([
          shopB.id,
          shopA.id,
        ]);
        const newest = (
          await t.http().get(`${API}/shops`).query({ sort: 'newest', pageSize: 50 }).expect(200)
        ).body;
        const created = await t.prisma.shop.findMany({
          where: { id: { in: newest.items.map((s: { id: string }) => s.id) } },
          select: { id: true, createdAt: true },
        });
        const at = new Map(created.map((c) => [c.id, c.createdAt.getTime()]));
        const times = newest.items.map((s: { id: string }) => at.get(s.id)!);
        expect(times).toEqual([...times].sort((x, y) => y - x));

        for (const query of [{ sort: 'cheap' }, { products: 9 }, { official: 'abc' }]) {
          await t.http().get(`${API}/shops`).query(query).expect(400);
        }
      } finally {
        await t.prisma.shop.updateMany({
          where: { id: { in: [shopA.id, shopB.id] } },
          data: { official: false, ratingCount: 0, ratingTotal: 0 },
        });
      }
    });

    it('GET /shops?q= hiểu viết tắt, sửa chính tả, đếm đúng theo dung lượng', async () => {
      const short = await t.http().get(`${API}/shops`).query({ q: 'ss s24' }).expect(200);
      expect(short.body.items.map((s: { id: string }) => s.id)).toEqual([shopB.id]);
      const typo = await t.http().get(`${API}/shops`).query({ q: 'samsumg s24' }).expect(200);
      expect(typo.body.items.map((s: { id: string }) => s.id)).toEqual([shopB.id]);
      // Sản phẩm kèm thẻ shop: không tìm thì hàng bán chạy nhất (tai nghe), có từ khóa thì hàng khớp trước
      const plain = await t.http().get(`${API}/shops`).query({ products: 1 }).expect(200);
      const plainB = plain.body.items.find((s: { id: string }) => s.id === shopB.id);
      expect(plainB.topProducts.map((x: { id: string }) => x.id)).toEqual([p.headphone!.id]);
      const found = await t
        .http()
        .get(`${API}/shops`)
        .query({ q: 'samsung', products: 2 })
        .expect(200);
      expect(found.body.items[0].topProducts.map((x: { id: string }) => x.id)).toEqual([
        p.samsung!.id,
        p.headphone!.id,
      ]);
      // Chỉ iPhone của shop A có bản 256GB
      const storage = await t
        .http()
        .get(`${API}/shops`)
        .query({ q: 'iphone 16 pro max 256gb' })
        .expect(200);
      expect(storage.body.items).toEqual([
        expect.objectContaining({ id: shopA.id, matchedCount: 1 }),
      ]);
    });

    describe('bộ tìm kiếm (SRC-02)', () => {
      type Body = {
        total: number;
        items: Array<{ id: string; name: string }>;
        search: {
          corrected: string | null;
          relaxed: string | null;
          understood: Array<{ kind: string; label: string }>;
          facets: {
            brands: Array<{ value: string; count: number }>;
            locations: Array<{ value: string; count: number }>;
            conditions: Array<{ value: string; count: number }>;
            inStock: number;
          };
        };
      };
      const find = async (query: object) => (await search(query)).body as Body;

      it('sửa lỗi chính tả, báo câu đã sửa; exact thì tìm đúng chữ đã gõ', async () => {
        const fixed = await find({ q: 'ipone 16' });
        expect(fixed.search.corrected).toBe('iphone 16');
        expect(fixed.total).toBeGreaterThan(0);
        const exact = await find({ q: 'ipone 16', exact: true });
        expect(exact.total).toBe(0);
        expect(exact.search.corrected).toBeNull();
        // Gõ đảo thứ tự 2 ký tự liền nhau: pg_trgm chấm thấp nhưng vẫn sửa được (Test 3, DM-14)
        const swapped = await find({ q: 'iphnoe' });
        expect(swapped.search.corrected).toBe('iphone');
        expect(swapped.total).toBeGreaterThan(0);
      });

      it('từ gõ dở không bị coi là lỗi chính tả', async () => {
        const res = await find({ q: 'ipho' });
        expect(res.total).toBeGreaterThan(0);
        expect(res.search.corrected).toBeNull();
      });

      it('hiểu viết liền, viết tắt, từ thừa, tên danh mục', async () => {
        const base = (await find({ q: 'iphone 16', sort: 'newest' })).items.map((i) => i.id);
        for (const q of ['iphone16', 'ip 16', 'mua iphone 16 gia re']) {
          expect((await find({ q, sort: 'newest' })).items.map((i) => i.id)).toEqual(base);
        }
        expect((await find({ q: 'ss s24' })).items.map((i) => i.id)).toEqual([p.samsung!.id]);
        expect((await find({ q: 'phu kien' })).items.map((i) => i.id)).toEqual([p.case!.id]);
      });

      it('máy đứng trước ốp lưng; tìm ốp thì ốp lên đầu', async () => {
        const phones = await find({ q: 'iphone 16' });
        expect(phones.items[0]!.id).not.toBe(p.case!.id);
        expect(phones.items.at(-1)!.id).toBe(p.case!.id);
        expect((await find({ q: 'op iphone 16' })).items[0]!.id).toBe(p.case!.id);
      });

      it('nhận dung lượng và giá, báo đã hiểu gì', async () => {
        const storage = await find({ q: 'iphone 16 pro max 256gb' });
        expect(storage.items.map((i) => i.id)).toEqual([p.iphone!.id]);
        expect(storage.search.understood).toEqual(
          expect.arrayContaining([{ kind: 'storage', label: '256GB' }]),
        );
        const cheap = await find({ q: 'ss duoi 19tr' });
        expect(cheap.items.map((i) => i.id)).toEqual([p.samsung!.id]);
        expect(cheap.search.understood).toEqual([
          { kind: 'brand', label: 'Samsung' },
          { kind: 'price', label: 'Dưới 19 triệu' },
        ]);
      });

      it('không có đúng yêu cầu thì nới điều kiện và báo rõ', async () => {
        const noStorage = await find({ q: 'iphone 16 pro max 2tb' });
        expect(noStorage.total).toBeGreaterThan(0);
        expect(noStorage.search.relaxed).toContain('2TB');
        const partial = await find({ q: 'iphone 77' });
        expect(partial.total).toBeGreaterThan(0);
        expect(partial.search.relaxed).toContain('iphone 77');
        expect((await find({ q: 'xyz' })).total).toBe(0);
      });

      it('bộ lọc hãng, nơi bán, tình trạng, còn hàng có số đếm', async () => {
        const all = await find({ q: 'iphone 16 pro max' });
        expect(all.search.facets.brands).toEqual([
          expect.objectContaining({ value: 'apple', count: all.total }),
        ]);
        expect(all.search.facets.conditions).toEqual(
          expect.arrayContaining([expect.objectContaining({ value: 'used', count: 1 })]),
        );
        const usedOnly = await find({ q: 'iphone 16 pro max', condition: 'used' });
        expect(usedOnly.items.map((i) => i.id)).toEqual([used.id]);
        // Đang lọc hàng cũ vẫn thấy số hàng mới để đổi lựa chọn
        expect(usedOnly.search.facets.conditions.map((c) => c.value)).toContain('new');
        const inStock = await find({ q: 'iphone 16 pro max', inStock: true });
        expect(inStock.items.some((i) => i.id === soldOut.id)).toBe(false);
        expect((await find({ q: 'iphone', location: 'Đà Nẵng' })).total).toBe(0);
      });

      it('chữ "cũ" trong câu tìm thành bộ lọc hàng cũ', async () => {
        const res = await find({ q: 'iphone 16 cu' });
        expect(res.items.map((i) => i.id)).toEqual([used.id]);
        expect(res.search.understood).toEqual(
          expect.arrayContaining([{ kind: 'condition', label: 'Hàng cũ' }]),
        );
      });

      it('phân trang đúng sau khi chấm điểm; tham số sai → 400', async () => {
        const page1 = await find({ q: 'iphone', pageSize: 2 });
        const page2 = await find({ q: 'iphone', pageSize: 2, page: 2 });
        expect(page1.total).toBe(page2.total);
        expect(page1.items.map((i) => i.id)).not.toEqual(page2.items.map((i) => i.id));
        await t.http().get(`${API}/products`).query({ q: 'iphone', condition: 'xx' }).expect(400);
        await t.http().get(`${API}/products`).query({ q: 'iphone', inStock: 'abc' }).expect(400);
      });

      it('không có từ khóa thì không kèm search', async () => {
        expect((await search()).body.search).toBeUndefined();
        expect((await search({ q: '&&&' })).body.search).toBeUndefined();
      });
    });
  });
});
