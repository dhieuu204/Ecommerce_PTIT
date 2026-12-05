/**
 * Nạp dữ liệu DEMO cho marketplace: bộ danh mục, 14 shop đã duyệt ở Hà Nội, TP.HCM, Đà Nẵng, gần 200 sản
 * phẩm điện tử có biến thể và ảnh (shop A, B có hàng gốc; 12 shop còn lại bán lại một phần với giá, tên, lượt bán
 * riêng, xem demo-listings.ts), ảnh bìa gian hàng (scripts/render-shop-covers.mjs), voucher shop, voucher sàn, và
 * đơn cũ đã hoàn tất kèm đánh giá, một phần đánh giá có ảnh (demo-history.ts), Flash Sale các khung tới hết
 * ngày mai (demo-flash-sales.ts).
 * Tên, giá, màu, dung lượng, thông số thu thập từ thegioididong.com (scripts/crawl-demo-products.mjs) và
 * fptshop.com.vn; ảnh là ảnh chính hãng (Apple, Samsung, Logitech...) hoặc ảnh của FPT Shop, chỉ dùng cho đồ án và
 * buổi demo. Ảnh nằm ở services/marketplace-service/seed/images.
 * Chạy cùng các phần khác bằng `pnpm seed:demo` ở thư mục gốc (cần infra đang chạy và database đã migrate).
 * Chạy lại không tạo trùng: shop đã có thì chỉ thêm sản phẩm demo còn thiếu (so theo tên).
 */
import '../env';
import { DEMO_SHOPS, DEMO_USERS, type ShopApplicationData } from '@san/shared';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma } from '../../generated/prisma';
import { ensureDefaultBrands } from '../brands/default-brands';
import { brandOf, foldText, words } from '../catalog/search/parse-query';
import { specsFromDescription, templateOf } from '../catalog/specs';
import { seedCategories } from '../categories/seed-categories';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../uploads/storage.service';
import { productImagePrefix, shopCoverPrefix, shopLogoPrefix } from '../uploads/uploads.controller';
import { seedDemoFlashSales } from './demo-flash-sales';
import {
  seedDemoFollows,
  seedDemoBuyerHistory,
  seedDemoHistory,
  seedDemoReviewImages,
} from './demo-history';
import { deriveListings, type DemoProduct } from './demo-listings';

const SEED_DIR = join(__dirname, '..', '..', 'seed');
const DAY = 24 * 60 * 60 * 1000;
/** Người tạo voucher sàn demo: lệnh trên máy chủ, không phải một admin cụ thể */
const SYSTEM_ID = '00000000-0000-0000-0000-000000000000';
/** Voucher demo chạy 90 ngày; chạy lại seed mà còn dưới 30 ngày thì gia hạn */
const VOUCHER_DAYS = 90;
const VOUCHER_MIN_LEFT_DAYS = 30;
/**
 * Bộ mã demo cũ (trước kho voucher VCH-05). Chạy seed thì kết thúc các mã này (giữ lại để đơn cũ vẫn xem được
 * mã đã dùng) và tạo bộ mã mới bên dưới.
 */
const RETIRED_CODES = [
  'TAOXANH500',
  'GALAXY10',
  'SAOVIET200',
  'PHUKIEN15',
  'MAYCU300',
  'SAN100K',
  'SAN5',
  'FREESHIP30K',
  'FREESHIP50K',
  'SAN50K',
];
/** Mã người mua demo đã lưu sẵn trong kho voucher, để trình diễn checkout tự áp */
const BUYER_SAVED_CODES = ['HK80K', 'HKSHIP25', 'TX300K', 'GH8'];
/** Shop demo có nhãn "Chính hãng": đại lý lớn bán hàng chính hãng (Táo Xanh, Galaxy Hub, Sao Việt, Laptop Bách Khoa, Phương Nam) */
const DEMO_OFFICIAL_SHOPS = ['A', 'B', 'C', 'E', 'L'] as const;

async function main() {
  const prisma = new PrismaService();
  const config = new AppConfig();
  const storage = new StorageService(config);
  const upload = (key: string, file: string) =>
    storage.putPublic(key, readFileSync(join(SEED_DIR, 'images', file)), 'image/webp');

  try {
    const created = await seedCategories(prisma);
    console.log(`Danh mục: thêm ${created} mục mới.`);

    const leaves = await prisma.category.findMany({
      where: { parentId: { not: null } },
      include: { parent: true },
    });
    const categories = new Map(leaves.map((c) => [c.name, c.id]));
    const templates = new Map(leaves.map((c) => [c.name, templateOf(c)]));
    // Thương hiệu (CAT-05): tạo hãng mặc định còn thiếu, gắn cho sản phẩm demo theo tên
    await ensureDefaultBrands(prisma);
    const brands = await prisma.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
    });
    const brandEntries = brands.map((b) => ({ key: b.slug, label: b.name, words: b.keywords }));
    const brandIds = new Map(brands.map((b) => [b.slug, b.id]));
    const base = (
      JSON.parse(readFileSync(join(SEED_DIR, 'demo-products.json'), 'utf8')) as {
        products: DemoProduct[];
      }
    ).products;
    const products = [...base, ...deriveListings(base)];

    type DemoShop = (typeof DEMO_SHOPS)[keyof typeof DEMO_SHOPS];

    /** Tạo một sản phẩm demo của shop: ảnh lên MinIO, biến thể và lịch sử nhập tồn ban đầu */
    const createDemoProduct = async (shop: DemoShop, p: DemoProduct, createdAt: Date) => {
      const categoryId = categories.get(p.category);
      if (!categoryId) throw new Error(`Không thấy danh mục "${p.category}"`);
      const images: Array<{ url: string; sort: number; option1Value: string | null }> = [];
      for (const [sort, img] of p.images.entries()) {
        const url = await upload(`${productImagePrefix(shop.owner.id)}demo-${img.file}`, img.file);
        images.push({ url, sort, option1Value: img.option1Value });
      }
      const prices = p.variants.map((v) => v.price);
      const brand = brandOf(words(foldText(p.name)), brandEntries);
      const specs = specsFromDescription(p.description, templates.get(p.category) ?? []);
      await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            shopId: shop.id,
            categoryId,
            brandId: brand && brandIds.get(brand.key),
            name: p.name,
            description: p.description,
            specs: specs as unknown as Prisma.InputJsonArray,
            weight: p.weight,
            option1Name: p.option1Name,
            option2Name: p.option2Name,
            minPrice: Math.min(...prices),
            maxPrice: Math.max(...prices),
            soldCount: p.soldCount,
            createdAt,
            images: { create: images },
          },
        });
        for (const [sort, v] of p.variants.entries()) {
          const variant = await tx.productVariant.create({
            data: { productId: product.id, sort, ...v },
          });
          if (v.stock > 0) {
            await tx.stockHistory.create({
              data: {
                variantId: variant.id,
                change: v.stock,
                stockAfter: v.stock,
                reason: 'Nhập ban đầu (dữ liệu demo)',
                createdBy: shop.owner.id,
                createdAt,
              },
            });
          }
        }
      });
    };

    for (const [code, shop] of Object.entries(DEMO_SHOPS) as Array<
      [keyof typeof DEMO_SHOPS, DemoShop]
    >) {
      const mine = products.filter((p) => p.shop === code);
      if (await prisma.shop.findUnique({ where: { id: shop.id } })) {
        // Shop đã có: chỉ thêm sản phẩm demo còn thiếu (so theo tên), khi dữ liệu demo có thêm hàng mới
        const have = new Set(
          (
            await prisma.product.findMany({ where: { shopId: shop.id }, select: { name: true } })
          ).map((p) => p.name),
        );
        const missing = mine.filter((p) => !have.has(p.name));
        // Đăng rải rác trong quá khứ để hàng thêm sau không chiếm hết mục "Hàng mới về"
        for (const [i, p] of missing.entries()) {
          await createDemoProduct(shop, p, new Date(Date.now() - (i * 3 + 2) * DAY));
        }
        console.log(
          missing.length
            ? `Shop ${shop.name}: thêm ${missing.length} sản phẩm demo mới.`
            : `Đã có shop ${shop.name} và đủ sản phẩm, bỏ qua.`,
        );
        continue;
      }
      // Địa chỉ lấy hàng: tỉnh theo tên (dữ liệu mẫu hoặc GHN thật), huyện/xã đầu tiên
      const province = await prisma.province.findFirst({
        // Chỉ lấy tỉnh có huyện và xã (GHN dev có dòng rỗng như "Hà Nội 02")
        where: { name: { contains: shop.city }, districts: { some: { wards: { some: {} } } } },
        orderBy: { id: 'asc' },
        include: {
          districts: {
            where: { wards: { some: {} } },
            take: 1,
            orderBy: { id: 'asc' },
            include: { wards: { take: 1 } },
          },
        },
      });
      const district = province?.districts[0];
      const ward = district?.wards[0];
      if (!province || !district || !ward) {
        throw new Error(
          'Chưa có danh sách tỉnh/huyện/xã. Chạy marketplace-service một lần (pnpm dev) để nạp, rồi chạy lại.',
        );
      }
      const logoUrl = await upload(
        `${shopLogoPrefix(shop.owner.id)}demo-logo.webp`,
        `shop-${code.toLowerCase()}-logo.webp`,
      );
      const pickupAddress = `${shop.street}, ${ward.name}, ${district.name}, ${province.name}`;
      const data: ShopApplicationData = {
        name: shop.name,
        description: shop.description,
        logoUrl,
        phone: shop.owner.phone,
        pickupAddress: {
          provinceId: province.id,
          districtId: district.id,
          wardCode: ward.code,
          provinceName: province.name,
          districtName: district.name,
          wardName: ward.name,
          street: shop.street,
        },
        bankAccount: { ...shop.bankAccount },
      };
      const joined = new Date(Date.now() - 120 * DAY);
      await prisma.shop.create({
        data: {
          id: shop.id,
          ownerId: shop.owner.id,
          status: 'ACTIVE',
          name: shop.name,
          description: shop.description,
          logoUrl,
          phone: shop.owner.phone,
          pickupProvinceId: province.id,
          pickupDistrictId: district.id,
          pickupWardCode: ward.code,
          pickupStreet: shop.street,
          pickupAddress,
          bankName: shop.bankAccount.bankName,
          bankAccountNumber: shop.bankAccount.accountNumber,
          bankAccountName: shop.bankAccount.accountName,
          createdAt: joined,
          applications: {
            create: {
              version: 1,
              type: 'REGISTER',
              status: 'APPROVED',
              data: data as object,
              requestKey: `demo-${shop.id}`,
              createdAt: joined,
              decidedAt: joined,
            },
          },
        },
      });

      for (const [index, p] of mine.entries()) {
        // Sản phẩm đăng rải rác trong 60 ngày qua để "Mới nhất" có thứ tự rõ
        await createDemoProduct(
          shop,
          p,
          new Date(Date.now() - (index * 3 + ((code.charCodeAt(0) - 65) % 3)) * DAY),
        );
      }
      console.log(`Đã tạo shop ${shop.name} với ${mine.length} sản phẩm.`);
    }

    // Nhãn "Chính hãng" (SHP-05) cho các đại lý lớn; admin đã gắn/gỡ lần nào (officialAt có giá trị) thì giữ nguyên

    const officialShops = DEMO_OFFICIAL_SHOPS.map((code) => DEMO_SHOPS[code].id);

    const marked = await prisma.shop.updateMany({
      where: { id: { in: officialShops }, officialAt: null },

      data: { official: true, officialAt: new Date() },
    });

    if (marked.count) console.log(`Gắn nhãn Chính hãng cho ${marked.count} shop.`);

    // Ảnh bìa gian hàng (SHP-07) cho shop demo chưa có ảnh bìa; seller đã tự đặt ảnh khác thì giữ nguyên
    let covers = 0;
    for (const [code, shop] of Object.entries(DEMO_SHOPS)) {
      const file = `shop-${code.toLowerCase()}-cover.webp`;
      if (!existsSync(join(SEED_DIR, 'images', file))) continue;
      const row = await prisma.shop.findUnique({
        where: { id: shop.id },
        select: { coverUrl: true },
      });
      if (!row || row.coverUrl) continue;
      const coverUrl = await upload(`${shopCoverPrefix(shop.owner.id)}demo-cover.webp`, file);
      await prisma.shop.update({ where: { id: shop.id }, data: { coverUrl } });
      covers++;
    }
    if (covers) console.log(`Đặt ảnh bìa cho ${covers} shop demo.`);

    await seedDemoVouchers(prisma);

    await seedDemoHistory(prisma, new Set(products.map((p) => p.name)));
    await seedDemoBuyerHistory(prisma);
    await seedDemoReviewImages(prisma);
    await seedDemoFollows(prisma);
    await seedDemoFlashSales(prisma, config);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});

/**
 * Voucher demo (VCH-01, VCH-04, VCH-05): kết thúc bộ mã cũ, tạo bộ mã mới (5 voucher shop, 4 voucher sàn
 * đang chạy, 1 voucher sàn sắp diễn ra), lưu sẵn vài mã vào kho của người mua demo.
 */
async function seedDemoVouchers(prisma: PrismaService): Promise<void> {
  const now = new Date();
  for (const code of RETIRED_CODES) {
    const old = await prisma.voucher.findUnique({ where: { code } });
    if (!old || old.endAt <= now) continue;
    await prisma.voucher.update({
      where: { id: old.id },
      data: { endAt: now, ...(old.startAt > now ? { startAt: now } : {}) },
    });
    console.log(`Đã kết thúc voucher cũ ${code}`);
  }

  const start = now;
  const end = new Date(start.getTime() + VOUCHER_DAYS * DAY);
  const soon = new Date(start.getTime() + 2 * DAY);
  const vouchers = [
    {
      shopId: DEMO_SHOPS.A.id,
      code: 'TX300K',
      name: 'Giảm 300.000đ đơn từ 10 triệu',
      discountType: 'AMOUNT' as const,
      value: 300_000,
      maxDiscount: null,
      minOrder: 10_000_000,
      createdBy: DEMO_SHOPS.A.owner.id,
    },
    {
      shopId: DEMO_SHOPS.B.id,
      code: 'GH8',
      name: 'Giảm 8% tối đa 400.000đ',
      discountType: 'PERCENT' as const,
      value: 8,
      maxDiscount: 400_000,
      minOrder: 2_000_000,
      createdBy: DEMO_SHOPS.B.owner.id,
    },
    {
      shopId: DEMO_SHOPS.C.id,
      code: 'SV150K',
      name: 'Giảm 150.000đ đơn từ 3 triệu',
      discountType: 'AMOUNT' as const,
      value: 150_000,
      maxDiscount: null,
      minOrder: 3_000_000,
      createdBy: DEMO_SHOPS.C.owner.id,
    },
    {
      shopId: DEMO_SHOPS.D.id,
      code: 'PK20',
      name: 'Giảm 20% tối đa 60.000đ',
      discountType: 'PERCENT' as const,
      value: 20,
      maxDiscount: 60_000,
      minOrder: 150_000,
      createdBy: DEMO_SHOPS.D.owner.id,
    },
    {
      shopId: DEMO_SHOPS.H.id,
      code: 'MC250K',
      name: 'Giảm 250.000đ đơn từ 6 triệu',
      discountType: 'AMOUNT' as const,
      value: 250_000,
      maxDiscount: null,
      minOrder: 6_000_000,
      createdBy: DEMO_SHOPS.H.owner.id,
    },
    {
      shopId: null,
      code: 'HK80K',
      name: 'Giảm 80.000đ đơn từ 1 triệu',
      discountType: 'AMOUNT' as const,
      value: 80_000,
      maxDiscount: null,
      minOrder: 1_000_000,
      createdBy: SYSTEM_ID,
    },
    {
      shopId: null,
      code: 'HK6',
      name: 'Giảm 6% tối đa 250.000đ',
      discountType: 'PERCENT' as const,
      value: 6,
      maxDiscount: 250_000,
      minOrder: 4_000_000,
      createdBy: SYSTEM_ID,
    },
    {
      shopId: null,
      code: 'HKSHIP25',
      name: 'Miễn phí vận chuyển tối đa 25.000đ',
      discountType: 'SHIPPING' as const,
      value: 25_000,
      maxDiscount: null,
      minOrder: 250_000,
      createdBy: SYSTEM_ID,
    },
    {
      shopId: null,
      code: 'HKSHIP40',
      name: 'Miễn phí vận chuyển tối đa 40.000đ đơn từ 1,5 triệu',
      discountType: 'SHIPPING' as const,
      value: 40_000,
      maxDiscount: null,
      minOrder: 1_500_000,
      createdBy: SYSTEM_ID,
    },
  ];
  const upcoming = {
    shopId: null,
    code: 'HKCUOITUAN',
    name: 'Cuối tuần giảm 120.000đ đơn từ 1,5 triệu',
    discountType: 'AMOUNT' as const,
    value: 120_000,
    maxDiscount: null,
    minOrder: 1_500_000,
    createdBy: SYSTEM_ID,
  };
  const all = [
    ...vouchers.map((v) => ({ ...v, startAt: start, endAt: end })),
    { ...upcoming, startAt: soon, endAt: new Date(soon.getTime() + VOUCHER_DAYS * DAY) },
  ];
  for (const v of all) {
    const existing = await prisma.voucher.findUnique({ where: { code: v.code } });
    if (existing) {
      // Chạy lại seed: voucher demo sắp hết hạn thì gia hạn để lúc trình diễn vẫn dùng được
      if (existing.endAt.getTime() < start.getTime() + VOUCHER_MIN_LEFT_DAYS * DAY) {
        await prisma.voucher.update({ where: { id: existing.id }, data: { endAt: v.endAt } });
        console.log(`Đã gia hạn voucher ${v.code}`);
      }
      continue;
    }
    await prisma.voucher.create({ data: { ...v, quantity: 200, perUserLimit: 1 } });
    console.log(`Đã tạo voucher ${v.code}`);
  }

  const toSave = await prisma.voucher.findMany({
    where: { code: { in: BUYER_SAVED_CODES } },
    select: { id: true },
  });
  const { count } = await prisma.savedVoucher.createMany({
    data: toSave.map((v) => ({ userId: DEMO_USERS.buyer.id, voucherId: v.id })),
    skipDuplicates: true,
  });
  if (count) console.log(`Lưu sẵn ${count} voucher vào kho của ${DEMO_USERS.buyer.email}.`);
}
